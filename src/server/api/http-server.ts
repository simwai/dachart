// HTTP API on the Node standard library (stdlib before a framework
// dependency -- the route surface is five endpoints). All errors render as
// RFC 7807 problem+json; data endpoints sit behind the JWT bearer check
// (authn before any resource access, 12-api-architecture).

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import { WebSocketServer } from "ws";

import type {
  AuthRequest,
  CandleSeriesResponse,
  StreamSubscribeMessage,
} from "../../shared/api-types.js";
import type { AuthService } from "../auth/auth-service.js";
import { verifyAccessToken } from "../auth/token.js";
import type { CandleStore } from "../data/candle-store.js";
import type { LiveStream } from "../data/live-stream.js";
import { HttpProblem, problemFromUnknown, type ProblemDetails } from "../errors.js";

const MAX_BODY_BYTES = 16_384;
const SYMBOL_PATTERN = /^[A-Z0-9.]{1,15}$/;
const CRYPTO_TIMEFRAMES = new Set(["1m", "1h", "1d"]);

export interface ApiDependencies {
  readonly authService: AuthService;
  readonly candleStore: CandleStore;
  readonly liveStream: LiveStream;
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

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_BODY_BYTES) {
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
  const record = body as Record<string, unknown>;
  const email = record["email"];
  const password = record["password"];
  if (typeof email !== "string" || typeof password !== "string") {
    throw new HttpProblem(400, "Invalid Body", "Fields email and password must be strings.");
  }
  return { email, password };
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
  if (!SYMBOL_PATTERN.test(symbolId)) {
    throw new HttpProblem(400, "Invalid Symbol", "Query parameter symbolId is missing or invalid.");
  }
  return symbolId;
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
    if (!CRYPTO_TIMEFRAMES.has(timeframe)) {
      throw new HttpProblem(400, "Invalid Timeframe", "timeframe must be one of 1m, 1h, 1d.");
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
              const message = JSON.parse(data.toString()) as StreamSubscribeMessage;
              if (message.type === "subscribe") {
                deps.liveStream.subscribe(ws, message.symbolId, message.timeframe);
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
