# ARCHITECTURE

The technical shape of DaChart: packages, the rules that hold them
apart, the wire contract, and the API surface. Per-directory detail
is in the [module map](docs/dev/01-module-map.md).

## 1. System shape

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'background': '#0F0A1A', 'primaryColor': '#6B21A8', 'primaryTextColor': '#E2E8F0', 'primaryBorderColor': '#7C3AED', 'lineColor': '#06B6D4', 'secondaryColor': '#7C3AED', 'tertiaryColor': '#0F0A1A'}}}%%
flowchart LR
    U["Browser<br/>(web app, Pine worker)"] -->|"REST and WebSocket<br/>/api/v1"| S["API server<br/>(Hono, TypeORM, SQLite)"]
    S -->|"candles, funding"| X["Exchanges<br/>(CCXT, Bybit, Binance data host)"]
    S -->|"stocks, fundamentals"| Y["Yahoo"]
    P["Paper service<br/>(own process, own database)"] -->|"live candles"| S
    M["MCP clients<br/>(AI assistants, API token)"] -->|"action routes"| S
    U -->|"anonymous usage events"| A["Umami<br/>(self-hosted)"]
    classDef core fill:#6B21A8,stroke:#7C3AED,color:#E2E8F0;
    classDef ext fill:#0F0A1A,stroke:#06B6D4,color:#E2E8F0;
    class S,P core;
    class U,X,Y,M,A ext;
```

## 2. Packages

| Package           | Name              | Contents                                                                                                                                                                                                                                         |
| ----------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/web`        | `@dachart/web`    | The Vue 3 app: views, components, Pinia stores, the Pine engine and worker under `src/pine/`, the guest workspace, i18n (en/de).                                                                                                                 |
| `apps/server`     | `@dachart/server` | The API server plus the paper service entry point: config, db, auth, mail, data adapters and stores, workspace services, the in-process MCP services under `src/mcp/`, the paper engine under `src/paper/`.                                      |
| `packages/shared` | `@dachart/shared` | The frozen candle format and the API wire contract (Zod schemas and types), strategy metrics (STERN, Calmar), the walk-forward methodology core, the drawing and share-snapshot formats. Imported by both apps as `@dachart/shared/<module>.js`. |
| `tests`           | (root)            | The Vitest suite, including the idiom gate and the package-boundary gate.                                                                                                                                                                        |
| `deploy`          | (root)            | The hosted deployment script, smoke check, nginx example and service units.                                                                                                                                                                      |

## 3. Dependency rules

- The two apps never import each other, by package name or by
  relative path. `@dachart/shared` never imports an app.
  `tests/package-boundaries.test.ts` fails the suite on any
  violation; [the gates are documented](docs/dev/02-result-idiom-and-gates.md).
- Shared is the only dependency both apps share, so the wire
  contract exists exactly once: a payload is a Zod schema in
  `packages/shared`, validated at the boundary, and typed from the
  schema everywhere else.
- The workspace installs with pnpm's hoisted linker (`.npmrc`), so
  the built server, which runs from the workspace root
  (`dist-server/server/main.js`), resolves the flat root
  `node_modules`. Each package still declares exactly the
  dependencies it uses.

## 4. Runtime topology

- **Web app:** a static Vite build (`dist/`), served under `/app/`.
  All Pine execution happens client-side in a web worker.
- **API server:** Node, Hono on `@hono/node-server`, default port 8787. Migrations apply automatically at startup. Auth is a JWT
  access token (jose, HS256, 15 minutes, held in memory by the web
  app) plus a rotating httpOnly refresh cookie; passwords are hashed
  with Argon2id.
- **Paper service:** a second process from the same package, default
  port 8791, with its own SQLite database. It consumes the API
  server's candle endpoints and books paper instances as live bars
  close.
- **Errors** on the API are RFC 7807 problem JSON
  (`application/problem+json`), one shape for every route.
- **Configuration** comes from the environment only and is validated
  before anything else starts; a missing or malformed required
  setting exits non-zero and names the setting. The full table is in
  the [ops runbook](docs/dev/04-deployment-and-ops.md).

## 5. API surface

All routes live under `/api/v1`. Market data is public (it relays
upstream exchange and Yahoo data, and guests use it); workspace
routes need a session; the `/api/v1/mcp/*` action routes and the
read endpoints listed in the in-app MCP guide accept an API token
instead.

| Area          | Routes                                                                                                                                                                                                                                                                                             |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth          | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/password-reset/request`, `POST /auth/password-reset/confirm`                                                                                                                     |
| Market data   | `GET /candles/crypto` (`end` pages backwards for backfill), `GET /candles/stock`, `GET /funding/crypto`, `GET /symbols/search`, `WS /stream` (`subscribe`/`unsubscribe` per symbol, timeframe and source)                                                                                          |
| Fundamentals  | `GET /fundamentals/stock`, `GET /fundamentals/stock-score`, `GET /fundamentals/stock-ownership`                                                                                                                                                                                                    |
| Layouts       | `GET/POST /layouts`, `PUT/DELETE /layouts/:id`, `GET/PUT /layouts/:id/drawings`, `POST/GET /layouts/:id/shares`, `DELETE /layouts/:id/shares/:shareId`, `PUT /layouts/:id/share-snapshot`                                                                                                          |
| Public shares | `GET /shares/:token`, `GET /shares/:token/candles`                                                                                                                                                                                                                                                 |
| Scripts       | `GET/POST /scripts`, `PUT/DELETE /scripts/:id`, `POST/GET /scripts/:id/grants`, `DELETE /scripts/:id/grants/:grantId`, `GET /scripts/:id/access`                                                                                                                                                   |
| Watchlist     | `GET/POST /watchlist`, `DELETE /watchlist/:id` (duplicate add: 409)                                                                                                                                                                                                                                |
| Alerts        | `GET/POST /alerts`, `PATCH/DELETE /alerts/:id`, `GET /alerts/:id/triggers`; script alerts: `GET /script-alerts/conditions`, `GET/POST /script-alerts`, `PATCH/DELETE /script-alerts/:id`, `GET /script-alerts/:id/triggers`                                                                        |
| Results       | `POST/GET /results`, `GET/DELETE /results/:id`, `POST/GET /series-plots`, `GET /series-plots/:id`                                                                                                                                                                                                  |
| API tokens    | `POST/GET /api-tokens`, `DELETE /api-tokens/:id`                                                                                                                                                                                                                                                   |
| Feedback      | `POST /feedback`, `GET /feedback` (admin accounts only)                                                                                                                                                                                                                                            |
| Roadmap       | `GET /roadmap`, `POST /roadmap/votes`                                                                                                                                                                                                                                                              |
| MCP actions   | `POST /mcp/open-chart`, `POST /mcp/drawings`, `POST /mcp/watchlist`, `POST/DELETE /mcp/scripts`, `POST/GET /mcp/layouts`, `GET /mcp/layouts/:id`, `POST /mcp/layout-studies`, `POST /mcp/layout-studies/remove`, `POST /mcp/layout-pane-symbol`, `GET /pending-view`, `POST /pending-view/consume` |
| Health        | `GET /health`                                                                                                                                                                                                                                                                                      |

## 6. Invariants

Three rules shape most of the code; each has its own document.

- **Closed candles only.** Every run, in the browser and on the
  server, is fed completed bars. Where each surface enforces it:
  [03-closed-candle-implementation](docs/dev/03-closed-candle-implementation.md).
- **Result over throws.** Failures return Results; `HttpProblem` is
  a value, not an exception. The four allowlisted throws and the
  gates: [02-result-idiom-and-gates](docs/dev/02-result-idiom-and-gates.md).
- **One exported declaration per file.** Classes, interfaces, enums,
  error types and schemas each live in their own file, so a module's
  public surface is its filename. The idiom gate enforces it.
