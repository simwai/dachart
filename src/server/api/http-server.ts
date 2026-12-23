// REST API on Hono, served through the @hono/node-server adapter.
// All routes live under the versioned /api/v1 prefix (URI-path versioning)
// and errors render as RFC 7807 problem+json (type, title, status, detail,
// instance). List endpoints answer the cursor-paginated envelope
// { data, nextCursor }; ids are opaque strings on the wire and numeric
// inside the services -- the conversion happens here, at the boundary.
// Data endpoints sit behind the JWT bearer check (authn before any
// resource access, 12-api-architecture).

import { createServer, type IncomingMessage, type Server } from "node:http";
import type { Duplex } from "node:stream";

import { getRequestListener } from "@hono/node-server";
import { Hono, type Context } from "hono";
import { WebSocketServer } from "ws";

import {
  addWatchlistItemRequestSchema,
  authRequestSchema,
  saveDrawingsRequestSchema,
  saveLayoutRequestSchema,
  saveScriptRequestSchema,
  type AuthRequest,
  type AuthResponse,
  type CandleSeriesResponse,
  type DrawingsResponse,
  type LayoutListResponse,
  type LayoutView,
  type SaveDrawingsRequest,
  type SaveLayoutRequest,
  type SaveScriptRequest,
  type ScriptListResponse,
  type ScriptView,
  type StreamClientMessage,
  type SymbolSearchResponse,
  type UserView,
  type WatchlistItemView,
  type WatchlistResponse,
} from "../../shared/api-types.js";
import { CRYPTO_TIMEFRAMES, SYMBOL_ID_PATTERN } from "../../shared/candle.js";
import type { AuthService, AuthRecord, UserRecord } from "../auth/auth-service.js";
import { verifyAccessToken } from "../auth/token.js";
import type { CandleStore } from "../data/candle-store.js";
import type { LiveStream } from "../data/live-stream.js";
import type { SymbolSearchService } from "../data/symbol-search-service.js";
import { HttpProblem, problemFromUnknown, type ProblemDetails } from "../errors.js";
import type { DrawingService, DrawingsRecord } from "../workspace/drawing-service.js";
import type { LayoutService, LayoutRecord } from "../workspace/layout-service.js";
import type { Page, PageRequest } from "../workspace/pagination.js";
import {
  MAX_SCRIPT_SOURCE_LENGTH,
  type ScriptService,
  type ScriptRecord,
} from "../workspace/script-service.js";
import type { WatchlistService, WatchlistItemRecord } from "../workspace/watchlist-service.js";

const MAX_BODY_BYTES = 16_384;
/** Script bodies carry a whole Pine source; they get their own ceiling. */
const MAX_SCRIPT_BODY_BYTES = MAX_SCRIPT_SOURCE_LENGTH + 65_536;
/** Drawing bodies can hold 500 drawings; they get their own ceiling. */
const MAX_DRAWINGS_BODY_BYTES = 512 * 1024;

/** List pages default to 50 items and never exceed 200 (12-api-architecture). */
const DEFAULT_PAGE_LIMIT = 50;
const MAX_PAGE_LIMIT = 200;

export interface ApiDependencies {
  readonly authService: AuthService;
  readonly candleStore: CandleStore;
  readonly liveStream: LiveStream;
  readonly layoutService: LayoutService;
  readonly drawingService: DrawingService;
  readonly watchlistService: WatchlistService;
  readonly scriptService: ScriptService;
  readonly symbolSearchService: SymbolSearchService;
  readonly jwtSecret: string;
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function problemResponse(c: Context, problem: ProblemDetails): Response {
  return new Response(JSON.stringify(problem), {
    status: problem.status,
    headers: { "content-type": "application/problem+json" },
  });
}

function notFoundProblem(c: Context): HttpProblem {
  return new HttpProblem(404, "Not Found", `No route for ${c.req.method} ${c.req.path}.`);
}

// --- Wire conversion: numeric service records become string-id views. ---

function userToWire(record: UserRecord): UserView {
  return { id: String(record.id), email: record.email };
}

function authToWire(record: AuthRecord): AuthResponse {
  return {
    accessToken: record.accessToken,
    tokenType: record.tokenType,
    expiresIn: record.expiresIn,
    user: userToWire(record.user),
  };
}

function layoutToWire(record: LayoutRecord): LayoutView {
  return { ...record, id: String(record.id) };
}

function drawingsToWire(record: DrawingsRecord): DrawingsResponse {
  return { layoutId: String(record.layoutId), drawings: record.drawings };
}

function scriptToWire(record: ScriptRecord): ScriptView {
  return { ...record, id: String(record.id) };
}

function watchlistItemToWire(record: WatchlistItemRecord): WatchlistItemView {
  return { ...record, id: String(record.id) };
}

/** Encode a page cursor: the last id of the page, base64url-opaque. */
function encodeCursor(id: number): string {
  return Buffer.from(String(id), "utf8").toString("base64url");
}

function pageToWire<T, W>(
  page: Page<T>,
  map: (item: T) => W,
): { data: W[]; nextCursor: string | null } {
  return {
    data: page.items.map(map),
    nextCursor: page.nextCursor === null ? null : encodeCursor(page.nextCursor),
  };
}

/**
 * Read the pagination query (?cursor=&limit=). An absent or unusable limit
 * falls back to the default (the candles endpoint's lenient style); a
 * malformed cursor is a 400 -- silently restarting the list would hide a
 * client bug.
 */
function readPageRequest(c: Context): PageRequest {
  const limitRaw = Number(c.req.query("limit"));
  const limit =
    Number.isInteger(limitRaw) && limitRaw >= 1
      ? Math.min(limitRaw, MAX_PAGE_LIMIT)
      : DEFAULT_PAGE_LIMIT;
  const cursorRaw = c.req.query("cursor");
  if (cursorRaw === undefined || cursorRaw === "") {
    return { cursor: undefined, limit };
  }
  const decoded = Buffer.from(cursorRaw, "base64url").toString("utf8");
  const cursor = Number(decoded);
  if (!/^[0-9]+$/.test(decoded) || !Number.isInteger(cursor) || cursor < 1) {
    throw new HttpProblem(
      400,
      "Invalid Cursor",
      "The cursor query parameter is not a valid page cursor.",
    );
  }
  return { cursor, limit };
}

async function readJsonBody(c: Context, maxBytes: number = MAX_BODY_BYTES): Promise<unknown> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = c.req.raw.body?.getReader();
  if (reader !== undefined) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel();
        throw new HttpProblem(413, "Body Too Large", "The request body exceeds the size limit.");
      }
      chunks.push(value);
    }
  }
  const text = Buffer.concat(chunks).toString("utf8");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new HttpProblem(400, "Invalid JSON", "The request body is not valid JSON.");
  }
}

function readAuthRequest(body: unknown): AuthRequest {
  if (typeof body !== "object" || body === null) {
    throw new HttpProblem(400, "Invalid Body", "Expected a JSON object with email and password.");
  }
  const parsed = authRequestSchema.safeParse(body);
  if (!parsed.success) {
    throw new HttpProblem(400, "Invalid Body", "Fields email and password must be strings.");
  }
  return parsed.data;
}

async function requireUserId(deps: ApiDependencies, c: Context): Promise<number> {
  const header = c.req.header("authorization");
  if (header === undefined || !header.startsWith("Bearer ")) {
    throw new HttpProblem(401, "Missing Token", "An Authorization bearer token is required.");
  }
  const verified = await verifyAccessToken(deps.jwtSecret, header.slice("Bearer ".length));
  if (!verified.ok) {
    throw new HttpProblem(401, "Invalid Token", "The access token is invalid or expired.");
  }
  return verified.value;
}

function readSymbolId(c: Context): string {
  const symbolId = c.req.query("symbolId") ?? "";
  if (!SYMBOL_ID_PATTERN.test(symbolId)) {
    throw new HttpProblem(400, "Invalid Symbol", "Query parameter symbolId is missing or invalid.");
  }
  return symbolId;
}

function readSaveLayoutRequest(body: unknown): SaveLayoutRequest {
  if (typeof body !== "object" || body === null) {
    throw new HttpProblem(400, "Invalid Body", "Expected a JSON object with name and state.");
  }
  const parsed = saveLayoutRequestSchema.safeParse(body);
  if (!parsed.success) {
    // The name is checked before the state, as the hand-rolled reader did:
    // a state failure keeps its own problem, anything else is the name.
    const issue = parsed.error.issues[0];
    if (issue?.path[0] === "state") {
      throw new HttpProblem(
        400,
        "Invalid Layout State",
        "The layout state does not match the layout contract.",
      );
    }
    throw new HttpProblem(400, "Invalid Body", "Field name must be a string.");
  }
  return parsed.data;
}

function readSaveDrawingsRequest(body: unknown): SaveDrawingsRequest {
  const parsed = saveDrawingsRequestSchema.safeParse(body);
  if (!parsed.success) {
    throw new HttpProblem(
      400,
      "Invalid Drawings",
      "The drawings do not match the drawing contract.",
    );
  }
  return parsed.data;
}

function readSaveScriptRequest(body: unknown): SaveScriptRequest {
  if (typeof body !== "object" || body === null) {
    throw new HttpProblem(400, "Invalid Body", "Expected a JSON object with name and source.");
  }
  const parsed = saveScriptRequestSchema.safeParse(body);
  if (!parsed.success) {
    throw new HttpProblem(400, "Invalid Body", "Fields name and source must be strings.");
  }
  return parsed.data;
}

/** Parse a positive integer path id; undefined when the segment is not one. */
function readPathId(segment: string | undefined): number | undefined {
  const id = Number(segment);
  return Number.isInteger(id) && id >= 1 ? id : undefined;
}

function createApp(deps: ApiDependencies): Hono {
  const app = new Hono();

  app.onError((error, c) => problemResponse(c, problemFromUnknown(error, c.req.path)));
  app.notFound((c) => problemResponse(c, notFoundProblem(c).toProblem(c.req.path)));

  app.get("/api/v1/health", () => jsonResponse(200, { status: "ok" }));

  app.post("/api/v1/auth/register", async (c) => {
    const credentials = readAuthRequest(await readJsonBody(c));
    const result = await deps.authService.register(credentials.email, credentials.password);
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path));
    }
    return jsonResponse(201, authToWire(result.value));
  });

  app.post("/api/v1/auth/login", async (c) => {
    const credentials = readAuthRequest(await readJsonBody(c));
    const result = await deps.authService.login(credentials.email, credentials.password);
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path));
    }
    return jsonResponse(200, authToWire(result.value));
  });

  app.get("/api/v1/auth/me", async (c) => {
    const userId = await requireUserId(deps, c);
    const result = await deps.authService.me(userId);
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path));
    }
    return jsonResponse(200, userToWire(result.value));
  });

  app.get("/api/v1/candles/crypto", async (c) => {
    await requireUserId(deps, c);
    const symbolId = readSymbolId(c);
    const timeframe = c.req.query("timeframe") ?? "1h";
    if (!CRYPTO_TIMEFRAMES.includes(timeframe)) {
      throw new HttpProblem(
        400,
        "Invalid Timeframe",
        `timeframe must be one of ${CRYPTO_TIMEFRAMES.join(", ")}.`,
      );
    }
    const limitRaw = Number(c.req.query("limit") ?? "500");
    const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 1000 ? limitRaw : 500;
    const result = await deps.candleStore.cryptoHistory(symbolId, timeframe, limit);
    if (!result.ok) {
      throw new HttpProblem(502, "Upstream Unavailable", "The crypto data source did not answer.");
    }
    const body: CandleSeriesResponse = { symbolId, timeframe, candles: result.value };
    return jsonResponse(200, body);
  });

  app.get("/api/v1/candles/stock", async (c) => {
    await requireUserId(deps, c);
    const symbolId = readSymbolId(c);
    const result = await deps.candleStore.stockDailyHistory(symbolId);
    if (!result.ok) {
      throw new HttpProblem(502, "Upstream Unavailable", "The stock data source did not answer.");
    }
    const body: CandleSeriesResponse = { symbolId, timeframe: "1d", candles: result.value };
    return jsonResponse(200, body);
  });

  app.get("/api/v1/symbols/search", async (c) => {
    await requireUserId(deps, c);
    const query = (c.req.query("q") ?? "").trim();
    if (query.length < 1 || query.length > 32) {
      throw new HttpProblem(400, "Invalid Query", "Query parameter q must be 1 to 32 characters.");
    }
    const result = await deps.symbolSearchService.search(query);
    if (!result.ok) {
      throw new HttpProblem(502, "Upstream Unavailable", "No symbol source answered.");
    }
    const body: SymbolSearchResponse = { results: result.value };
    return jsonResponse(200, body);
  });

  app.get("/api/v1/layouts", async (c) => {
    const userId = await requireUserId(deps, c);
    const page = await deps.layoutService.list(userId, readPageRequest(c));
    const body: LayoutListResponse = pageToWire(page, layoutToWire);
    return jsonResponse(200, body);
  });

  app.post("/api/v1/layouts", async (c) => {
    const userId = await requireUserId(deps, c);
    const request = readSaveLayoutRequest(await readJsonBody(c));
    const result = await deps.layoutService.create(userId, request.name, request.state);
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path));
    }
    return jsonResponse(201, layoutToWire(result.value));
  });

  app.get("/api/v1/layouts/:id/drawings", async (c) => {
    const layoutId = readPathId(c.req.param("id"));
    if (layoutId === undefined) {
      throw notFoundProblem(c);
    }
    const userId = await requireUserId(deps, c);
    const result = await deps.drawingService.get(userId, layoutId);
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path));
    }
    const body: DrawingsResponse = drawingsToWire(result.value);
    return jsonResponse(200, body);
  });

  app.put("/api/v1/layouts/:id/drawings", async (c) => {
    const layoutId = readPathId(c.req.param("id"));
    if (layoutId === undefined) {
      throw notFoundProblem(c);
    }
    const userId = await requireUserId(deps, c);
    const request = readSaveDrawingsRequest(await readJsonBody(c, MAX_DRAWINGS_BODY_BYTES));
    const result = await deps.drawingService.replace(userId, layoutId, {
      drawings: request.drawings,
    });
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path));
    }
    const body: DrawingsResponse = drawingsToWire(result.value);
    return jsonResponse(200, body);
  });

  app.put("/api/v1/layouts/:id", async (c) => {
    const layoutId = readPathId(c.req.param("id"));
    if (layoutId === undefined) {
      throw notFoundProblem(c);
    }
    const userId = await requireUserId(deps, c);
    const request = readSaveLayoutRequest(await readJsonBody(c));
    const result = await deps.layoutService.update(userId, layoutId, request.name, request.state);
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path));
    }
    return jsonResponse(200, layoutToWire(result.value));
  });

  app.delete("/api/v1/layouts/:id", async (c) => {
    const layoutId = readPathId(c.req.param("id"));
    if (layoutId === undefined) {
      throw notFoundProblem(c);
    }
    const userId = await requireUserId(deps, c);
    const result = await deps.layoutService.remove(userId, layoutId);
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path));
    }
    return new Response(null, { status: 204 });
  });

  app.get("/api/v1/scripts", async (c) => {
    const userId = await requireUserId(deps, c);
    const page = await deps.scriptService.list(userId, readPageRequest(c));
    const body: ScriptListResponse = pageToWire(page, scriptToWire);
    return jsonResponse(200, body);
  });

  app.post("/api/v1/scripts", async (c) => {
    const userId = await requireUserId(deps, c);
    const request = readSaveScriptRequest(await readJsonBody(c, MAX_SCRIPT_BODY_BYTES));
    const result = await deps.scriptService.create(userId, request.name, request.source);
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path));
    }
    return jsonResponse(201, scriptToWire(result.value));
  });

  app.put("/api/v1/scripts/:id", async (c) => {
    const scriptId = readPathId(c.req.param("id"));
    if (scriptId === undefined) {
      throw notFoundProblem(c);
    }
    const userId = await requireUserId(deps, c);
    const request = readSaveScriptRequest(await readJsonBody(c, MAX_SCRIPT_BODY_BYTES));
    const result = await deps.scriptService.update(userId, scriptId, request.name, request.source);
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path));
    }
    return jsonResponse(200, scriptToWire(result.value));
  });

  app.delete("/api/v1/scripts/:id", async (c) => {
    const scriptId = readPathId(c.req.param("id"));
    if (scriptId === undefined) {
      throw notFoundProblem(c);
    }
    const userId = await requireUserId(deps, c);
    const result = await deps.scriptService.remove(userId, scriptId);
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path));
    }
    return new Response(null, { status: 204 });
  });

  app.get("/api/v1/watchlist", async (c) => {
    const userId = await requireUserId(deps, c);
    const page = await deps.watchlistService.list(userId, readPageRequest(c));
    const body: WatchlistResponse = pageToWire(page, watchlistItemToWire);
    return jsonResponse(200, body);
  });

  app.post("/api/v1/watchlist", async (c) => {
    const userId = await requireUserId(deps, c);
    const ref = addWatchlistItemRequestSchema.safeParse(await readJsonBody(c));
    if (!ref.success) {
      throw new HttpProblem(
        400,
        "Invalid Body",
        "Expected a JSON object with a valid symbolId and source.",
      );
    }
    const result = await deps.watchlistService.add(userId, ref.data);
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path));
    }
    return jsonResponse(201, watchlistItemToWire(result.value));
  });

  app.delete("/api/v1/watchlist/:id", async (c) => {
    const watchlistId = readPathId(c.req.param("id"));
    if (watchlistId === undefined) {
      throw notFoundProblem(c);
    }
    const userId = await requireUserId(deps, c);
    const result = await deps.watchlistService.remove(userId, watchlistId);
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path));
    }
    return new Response(null, { status: 204 });
  });

  return app;
}

async function handleStreamUpgrade(
  deps: ApiDependencies,
  streamServer: WebSocketServer,
  req: IncomingMessage,
  socket: Duplex,
  head: Buffer,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname !== "/api/v1/stream") {
    socket.destroy();
    return;
  }
  const token = url.searchParams.get("token") ?? "";
  try {
    const verified = await verifyAccessToken(deps.jwtSecret, token);
    if (!verified.ok) {
      socket.destroy();
      return;
    }
    streamServer.handleUpgrade(req, socket, head, (ws) => {
      ws.on("message", (data) => {
        try {
          const message = JSON.parse(data.toString()) as StreamClientMessage;
          if (message.type === "subscribe") {
            deps.liveStream.subscribe(ws, message.symbolId, message.timeframe);
          } else if (message.type === "unsubscribe") {
            deps.liveStream.unsubscribe(ws, message.symbolId, message.timeframe);
          }
        } catch {
          // A malformed frame is ignored; the socket stays usable.
        }
      });
    });
  } catch {
    socket.destroy();
  }
}

export function createApiServer(deps: ApiDependencies): Server {
  const app = createApp(deps);
  const server = createServer(getRequestListener(app.fetch));

  const streamServer = new WebSocketServer({ noServer: true });
  server.on("upgrade", (req, socket, head) => {
    void handleStreamUpgrade(deps, streamServer, req, socket, head);
  });

  return server;
}
