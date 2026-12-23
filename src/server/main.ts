// DaChart API server entry point.
// Order matters: configuration is validated before any side effect, the
// database is migrated, and only then does the server start listening.
// Shutdown is one idempotent path with a bounded timeout (14-app-lifecycle).

import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { migrate } from "drizzle-orm/libsql/migrator";

import { createApiServer } from "./api/http-server.js";
import { AuthService } from "./auth/auth-service.js";
import { loadConfig } from "./config.js";
import { createDatabase } from "./db/client.js";
import { BybitAdapter } from "./data/bybit-adapter.js";
import { CandleStore } from "./data/candle-store.js";
import { LiveStream } from "./data/live-stream.js";
import { SymbolSearchService } from "./data/symbol-search-service.js";
import { YahooAdapter } from "./data/yahoo-adapter.js";
import { DrawingService } from "./workspace/drawing-service.js";
import { LayoutService } from "./workspace/layout-service.js";
import { ScriptService } from "./workspace/script-service.js";
import { WatchlistService } from "./workspace/watchlist-service.js";

const SHUTDOWN_TIMEOUT_MS = 5_000;

async function start(): Promise<void> {
  const config = loadConfig();

  if (config.dbUrl.startsWith("file:")) {
    mkdirSync(dirname(config.dbUrl.slice("file:".length)), { recursive: true });
  }
  const db = createDatabase(config.dbUrl);
  const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));
  await migrate(db, { migrationsFolder });

  const bybit = new BybitAdapter({
    hostname: config.bybitHostname,
    httpsProxy: config.httpsProxy,
  });
  const yahoo = new YahooAdapter();
  const authService = new AuthService(db, config.jwtSecret);
  const candleStore = new CandleStore(db, bybit, yahoo);
  const liveStream = new LiveStream(bybit);

  const server = createApiServer({
    authService,
    candleStore,
    liveStream,
    layoutService: new LayoutService(db),
    drawingService: new DrawingService(db),
    watchlistService: new WatchlistService(db),
    scriptService: new ScriptService(db),
    symbolSearchService: new SymbolSearchService(bybit, yahoo),
    jwtSecret: config.jwtSecret,
  });

  await new Promise<void>((resolve) => {
    server.listen(config.port, resolve);
  });
  process.stderr.write(`dachart api listening on port ${config.port}\n`);

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    const force = setTimeout(() => {
      process.stderr.write(`dachart api shutdown timed out after ${signal}\n`);
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    server.close(() => {
      clearTimeout(force);
      process.stderr.write(`dachart api stopped (${signal})\n`);
      process.exit(0);
    });
  };
  process.on("SIGINT", () => {
    shutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    shutdown("SIGTERM");
  });
}

start().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "unknown startup failure";
  process.stderr.write(`dachart api failed to start: ${message}\n`);
  process.exit(1);
});
