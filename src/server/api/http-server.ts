// HTTP API on the Node standard library (stdlib before a framework
// dependency -- the route surface is five endpoints). All errors render as
// RFC 7807 problem+json; data endpoints sit behind the JWT bearer check
// (authn before any resource access, 12-api-architecture).

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import { WebSocketServer } from "ws";

import {
  addWatchlistItemRequestSchema,
  authRequestSchema,
  saveDrawingsRequestSchema,
  saveLayoutRequestSchema,
  saveScriptRequestSchema,
  type AuthRequest,
  type CandleSeriesResponse,
  type DrawingsResponse,
  type LayoutListResponse,
  type SaveDrawingsRequest,
  type SaveLayoutRequest,
  type SaveScriptRequest,
  type ScriptListResponse,
  type StreamClientMessage,
  type SymbolSearchResponse,
  type WatchlistResponse,
} from "../../shared/api-types.js";
import { CRYPTO_TIMEFRAMES, SYMBOL_ID_PATTERN } from "../../shared/candle.js";
import type { AuthService } from "../auth/auth-service.js";
import { verifyAccessToken } from "../auth/token.js";
import type { CandleStore } from "../data/candle-store.js";
import type { LiveStream } from "../data/live-stream.js";
import type { SymbolSearchService } from "../data/symbol-search-service.js";
import { HttpProblem, problemFromUnknown, type ProblemDetails } from "../errors.js";
import type { DrawingService } from "../workspace/drawing-service.js";
import type { LayoutService } from "../workspace/layout-service.js";
import { MAX_SCRIPT_SOURCE_LENGTH, type ScriptService } from "../workspace/script-service.js";
import type { WatchlistService } from "../workspace/watchlist-service.js";

const MAX_BODY_BYTES = 16_384;
/** Script bodies carry a whole Pine source; they get their own ceiling. */
const MAX_SCRIPT_BODY_BYTES = MAX_SCRIPT_SOURCE_LENGTH + 65_536;
/** Drawing bodies can hold 500 drawings; they get their own ceiling. */
const MAX_DRAWINGS_BODY_BYTES = 512 * 1024;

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

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json" });
  res.end(payload);
}

function sendProblem(res: ServerResponse, problem: ProblemDetails): void {
  res.writeHead(problem.status, { "content-type": "application/problem+json" });
  res.end(JSON.stringify(problem));
}

async function readJsonBody(
  req: IncomingMessage,
  maxBytes: number = MAX_BODY_BYTES,
): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBytes) {
      throw new HttpProblem(413, "Body Too Large", "The request body exceeds the size limit.");
    }
    chunks.push(buffer);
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

async function requireUserId(deps: ApiDependencies, req: IncomingMessage): Promise<number> {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new HttpProblem(401, "Missing Token", "An Authorization bearer token is required.");
  }
  const verified = await verifyAccessToken(deps.jwtSecret, header.slice("Bearer ".length));
  if (!verified.ok) {
    throw new HttpProblem(401, "Invalid Token", "The access token is invalid or expired.");
  }
  return verified.value;
}

function readSymbolId(url: URL): string {
  const symbolId = url.searchParams.get("symbolId") ?? "";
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

async function handleRequest(deps: ApiDependencies, req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname;
  const method = req.method ?? "GET";

  if (method === "GET" && path === "/api/health") {
    sendJson(res, 200, { status: "ok" });
    return;
  }

  if (method === "POST" && (path === "/api/auth/register" || path === "/api/auth/login")) {
    const credentials = readAuthRequest(await readJsonBody(req));
    const result =
      path === "/api/auth/register"
        ? await deps.authService.register(credentials.email, credentials.password)
        : await deps.authService.login(credentials.email, credentials.password);
    if (!result.ok) {
      sendProblem(res, result.error.toProblem());
      return;
    }
    sendJson(res, path === "/api/auth/register" ? 201 : 200, result.value);
    return;
  }

  if (method === "GET" && path === "/api/auth/me") {
    const userId = await requireUserId(deps, req);
    const result = await deps.authService.me(userId);
    if (!result.ok) {
      sendProblem(res, result.error.toProblem());
      return;
    }
    sendJson(res, 200, result.value);
    return;
  }

  if (method === "GET" && path === "/api/candles/crypto") {
    await requireUserId(deps, req);
    const symbolId = readSymbolId(url);
    const timeframe = url.searchParams.get("timeframe") ?? "1h";
    if (!CRYPTO_TIMEFRAMES.includes(timeframe)) {
      throw new HttpProblem(
        400,
        "Invalid Timeframe",
        `timeframe must be one of ${CRYPTO_TIMEFRAMES.join(", ")}.`,
      );
    }
    const limitRaw = Number(url.searchParams.get("limit") ?? "500");
    const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 1000 ? limitRaw : 500;
    const result = await deps.candleStore.cryptoHistory(symbolId, timeframe, limit);
    if (!result.ok) {
      throw new HttpProblem(502, "Upstream Unavailable", "The crypto data source did not answer.");
    }
    const body: CandleSeriesResponse = { symbolId, timeframe, candles: result.value };
    sendJson(res, 200, body);
    return;
  }

  if (method === "GET" && path === "/api/candles/stock") {
    await requireUserId(deps, req);
    const symbolId = readSymbolId(url);
    const result = await deps.candleStore.stockDailyHistory(symbolId);
    if (!result.ok) {
      throw new HttpProblem(502, "Upstream Unavailable", "The stock data source did not answer.");
    }
    const body: CandleSeriesResponse = { symbolId, timeframe: "1d", candles: result.value };
    sendJson(res, 200, body);
    return;
  }

  if (method === "GET" && path === "/api/symbols/search") {
    await requireUserId(deps, req);
    const query = (url.searchParams.get("q") ?? "").trim();
    if (query.length < 1 || query.length > 32) {
      throw new HttpProblem(400, "Invalid Query", "Query parameter q must be 1 to 32 characters.");
    }
    const result = await deps.symbolSearchService.search(query);
    if (!result.ok) {
      throw new HttpProblem(502, "Upstream Unavailable", "No symbol source answered.");
    }
    const body: SymbolSearchResponse = { results: result.value };
    sendJson(res, 200, body);
    return;
  }

  if (method === "GET" && path === "/api/layouts") {
    const userId = await requireUserId(deps, req);
    const body: LayoutListResponse = { layouts: await deps.layoutService.list(userId) };
    sendJson(res, 200, body);
    return;
  }

  if (method === "POST" && path === "/api/layouts") {
    const userId = await requireUserId(deps, req);
    const request = readSaveLayoutRequest(await readJsonBody(req));
    const result = await deps.layoutService.create(userId, request.name, request.state);
    if (!result.ok) {
      sendProblem(res, result.error.toProblem());
      return;
    }
    sendJson(res, 201, result.value);
    return;
  }

  const drawingsLayoutId = readPathId(path.split("/")[3]);
  const isDrawingsPath = path.split("/").length === 5 && path.split("/")[4] === "drawings";
  if (
    method === "GET" &&
    path.startsWith("/api/layouts/") &&
    isDrawingsPath &&
    drawingsLayoutId !== undefined
  ) {
    const userId = await requireUserId(deps, req);
    const result = await deps.drawingService.get(userId, drawingsLayoutId);
    if (!result.ok) {
      sendProblem(res, result.error.toProblem());
      return;
    }
    const body: DrawingsResponse = result.value;
    sendJson(res, 200, body);
    return;
  }

  if (
    method === "PUT" &&
    path.startsWith("/api/layouts/") &&
    isDrawingsPath &&
    drawingsLayoutId !== undefined
  ) {
    const userId = await requireUserId(deps, req);
    const request = readSaveDrawingsRequest(await readJsonBody(req, MAX_DRAWINGS_BODY_BYTES));
    const result = await deps.drawingService.replace(userId, drawingsLayoutId, {
      drawings: request.drawings,
    });
    if (!result.ok) {
      sendProblem(res, result.error.toProblem());
      return;
    }
    const body: DrawingsResponse = result.value;
    sendJson(res, 200, body);
    return;
  }

  const layoutId = readPathId(path.split("/")[3]);
  if (method === "PUT" && path.startsWith("/api/layouts/") && layoutId !== undefined) {
    const userId = await requireUserId(deps, req);
    const request = readSaveLayoutRequest(await readJsonBody(req));
    const result = await deps.layoutService.update(userId, layoutId, request.name, request.state);
    if (!result.ok) {
      sendProblem(res, result.error.toProblem());
      return;
    }
    sendJson(res, 200, result.value);
    return;
  }

  if (method === "DELETE" && path.startsWith("/api/layouts/") && layoutId !== undefined) {
    const userId = await requireUserId(deps, req);
    const result = await deps.layoutService.remove(userId, layoutId);
    if (!result.ok) {
      sendProblem(res, result.error.toProblem());
      return;
    }
    res.writeHead(204);
    res.end();
    return;
  }

  if (method === "GET" && path === "/api/scripts") {
    const userId = await requireUserId(deps, req);
    const body: ScriptListResponse = { scripts: await deps.scriptService.list(userId) };
    sendJson(res, 200, body);
    return;
  }

  if (method === "POST" && path === "/api/scripts") {
    const userId = await requireUserId(deps, req);
    const request = readSaveScriptRequest(await readJsonBody(req, MAX_SCRIPT_BODY_BYTES));
    const result = await deps.scriptService.create(userId, request.name, request.source);
    if (!result.ok) {
      sendProblem(res, result.error.toProblem());
      return;
    }
    sendJson(res, 201, result.value);
    return;
  }

  const scriptId = readPathId(path.split("/")[3]);
  if (method === "PUT" && path.startsWith("/api/scripts/") && scriptId !== undefined) {
    const userId = await requireUserId(deps, req);
    const request = readSaveScriptRequest(await readJsonBody(req, MAX_SCRIPT_BODY_BYTES));
    const result = await deps.scriptService.update(userId, scriptId, request.name, request.source);
    if (!result.ok) {
      sendProblem(res, result.error.toProblem());
      return;
    }
    sendJson(res, 200, result.value);
    return;
  }

  if (method === "DELETE" && path.startsWith("/api/scripts/") && scriptId !== undefined) {
    const userId = await requireUserId(deps, req);
    const result = await deps.scriptService.remove(userId, scriptId);
    if (!result.ok) {
      sendProblem(res, result.error.toProblem());
      return;
    }
    res.writeHead(204);
    res.end();
    return;
  }

  if (method === "GET" && path === "/api/watchlist") {
    const userId = await requireUserId(deps, req);
    const body: WatchlistResponse = { items: await deps.watchlistService.list(userId) };
    sendJson(res, 200, body);
    return;
  }

  if (method === "POST" && path === "/api/watchlist") {
    const userId = await requireUserId(deps, req);
    const ref = addWatchlistItemRequestSchema.safeParse(await readJsonBody(req));
    if (!ref.success) {
      throw new HttpProblem(
        400,
        "Invalid Body",
        "Expected a JSON object with a valid symbolId and source.",
      );
    }
    const result = await deps.watchlistService.add(userId, ref.data);
    if (!result.ok) {
      sendProblem(res, result.error.toProblem());
      return;
    }
    sendJson(res, 201, result.value);
    return;
  }

  const watchlistId = readPathId(path.split("/")[3]);
  if (method === "DELETE" && path.startsWith("/api/watchlist/") && watchlistId !== undefined) {
    const userId = await requireUserId(deps, req);
    const result = await deps.watchlistService.remove(userId, watchlistId);
    if (!result.ok) {
      sendProblem(res, result.error.toProblem());
      return;
    }
    res.writeHead(204);
    res.end();
    return;
  }

  throw new HttpProblem(404, "Not Found", `No route for ${method} ${path}.`);
}

export function createApiServer(deps: ApiDependencies): Server {
  const server = createServer((req, res) => {
    handleRequest(deps, req, res).catch((error: unknown) => {
      sendProblem(res, problemFromUnknown(error));
    });
  });

  const streamServer = new WebSocketServer({ noServer: true });
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== "/api/stream") {
      socket.destroy();
      return;
    }
    const token = url.searchParams.get("token") ?? "";
    verifyAccessToken(deps.jwtSecret, token)
      .then((verified) => {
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
      })
      .catch(() => {
        socket.destroy();
      });
  });

  return server;
}
