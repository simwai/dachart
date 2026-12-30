# DaChart

TradingView-style charting workstation: multi-pane charts, a Pine script
editor with debugger and strategy tester, drawings, alerts, bar replay and
share links. It runs as a guest workspace in the browser with no account, or
with an account whose layouts, scripts and watchlist live on the server.

## Go To

| Document                                                                                  | What it covers                                                                                                                                |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| [MCP server](mcp/README.md)                                                               | The stdio MCP server that pushes result packages and series plots into DaChart and drives chart setup actions.                                |
| [MCP registry runbook](mcp/REGISTRY.md)                                                   | How the MCP server gets published to the official MCP Registry, and what is still blocking it.                                                |
| [Glossary](GLOSSARY.md)                                                                   | The project's own terms: pane, study, result package, series plot, share snapshot.                                                            |
| [User guide (EN)](docs/user-guide.en.md) / [Benutzerhandbuch (DE)](docs/user-guide.de.md) | How to use DaChart, the execution model and the Pine limitations. The in-app documentation page renders these files, so the two cannot drift. |
| [License](LICENSE)                                                                        | AGPL-3.0.                                                                                                                                     |

## What it does

- **Charts:** 1-4 panes per layout, candles and Heikin Ashi, crosshair with
  data window, drawings per layout, bar replay, history backfill when
  scrolling left (the series stops at the symbol's listing start).
- **Market data:** crypto from Bybit plus the CCXT exchange registry as
  selectable per-pane sources, funding-rate history for the tester, stocks
  from Yahoo (daily bars). Symbol search ranks across all sources.
- **Pine:** editor with debugger; indicators and strategies run in a web
  worker (OpenPineScript) on closed candles only; the strategy tester
  reports the full metric set (including Calmar and STERN) and exports
  results.
- **Alerts:** one-shot price alerts, and script alerts that a server-side
  evaluator re-checks every minute against the script's declared
  `alertcondition` on closed bars (at most 50 active script alerts per
  account). Trigger history is kept in the app; delivery is in-app only.
- **Accounts and guests:** without an account the whole workspace (layouts,
  drawings, scripts, watchlist) is stored in the browser and migrates into
  the account on first sign-in. Server-side alerts, API tokens and share
  links are account-only.
- **Sharing:** a layout can be published as a public share link (only the
  token's SHA-256 is stored) and renders read-only for anonymous visitors.
- **Results:** backtest and forward result packages and computed series
  plots are pushed into the Results view by the MCP server (see the
  [MCP server](mcp/README.md)) or directly over the REST API with an API
  token.
- **Interface language:** English and German.

## Stack

- **Server:** TypeScript (strict, ESM) on Node 24, Hono on
  `@hono/node-server`, TypeORM + better-sqlite3 (SQLite file locally),
  Zod-validated configuration and API payloads. Auth is a JWT access token
  (jose, HS256, 15 minutes, held in memory by the web app) plus a rotating
  httpOnly refresh cookie, so a reload restores the session. Passwords are
  hashed with Argon2id (@node-rs/argon2).
- **Data:** CCXT for the exchange adapters (dedicated Bybit adapter, a
  Binance public-data host, and the on-demand registry of CCXT exchanges)
  and yahoo-finance2 v4 for stocks. Everything is normalised into one
  frozen candle format (`packages/shared/src/candle.ts`) and cached in the candle
  store.
- **Web:** Vue 3 Composition API (`<script setup lang="ts">`), Pinia,
  Lightweight Charts v5, Vite, Tailwind CSS v4, vue-i18n and Phosphor
  icons. Own components only -- no component library. Design tokens are
  CSS variables (`apps/web/src/styles.css`); every button carries a Phosphor
  icon.

## Configuration

Secrets come from the environment only. Copy the example and fill it in:

```bash
cp .env.example .env
```

| Setting                                       | Required | Default                   | Meaning                                                                                                                        |
| --------------------------------------------- | -------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `DACHART_JWT_SECRET`                          | yes      | --                        | JWT signing secret, min 32 characters.                                                                                         |
| `DACHART_PORT`                                | no       | `8787`                    | API server port.                                                                                                               |
| `DACHART_DB_URL`                              | no       | `file:data/dachart.db`    | SQLite location: `file:<path>` for a file, `:memory:` for a throwaway in-memory store.                                         |
| `DACHART_BYBIT_HOSTNAME`                      | no       | `bybit.com`               | Bybit REST host. Use `manepa.jp` where `api.bybit.com` is geo-blocked (the mirror serves the identical v5 API).                |
| `DACHART_BINANCE_HOSTNAME`                    | no       | `data-api.binance.vision` | Binance public-data host (the main host refuses some locations with HTTP 451; the public-data host serves the same spot data). |
| `DACHART_PUBLIC_BASE_URL`                     | no       | request origin            | Public origin the app is reached at; share links and password-reset links are built on it.                                     |
| `DACHART_ADMIN_EMAILS`                        | no       | --                        | Comma-separated account emails allowed to read the feedback inbox in the app.                                                  |
| `DACHART_SMTP_HOST`                           | no       | --                        | Outgoing mail server for password resets. Without a host no mail is sent; reset links are written to the server log instead.   |
| `DACHART_SMTP_PORT`                           | no       | `587`                     | SMTP port (465 implies TLS; `DACHART_SMTP_SECURE=true/false` overrides).                                                       |
| `DACHART_SMTP_USER` / `DACHART_SMTP_PASSWORD` | no       | --                        | SMTP credentials.                                                                                                              |
| `DACHART_MAIL_FROM`                           | no       | --                        | Sender address for reset mail; host and sender are both required for delivery.                                                 |
| `HTTPS_PROXY` / `HTTP_PROXY`                  | no       | --                        | Egress proxy for the data adapters, honoured when set.                                                                         |

Startup validates the configuration before anything else: a missing or
malformed required setting exits non-zero and names the setting.

## Run

For running your own deployment (Docker Compose or PM2) instead of
developing, see [docs/deployment.md](docs/deployment.md).

```bash
corepack pnpm install # pnpm workspace; the version is pinned in package.json
corepack pnpm run dev:server # API on :8787 (migrations apply automatically at start)
corepack pnpm run dev:web    # web app on :5173, /api proxied to the API server
```

Open http://localhost:5173. The workspace loads immediately as a guest;
registering an account moves the guest workspace into it. The default
layout is BTCUSDT 1m streaming live from Bybit next to AAPL daily history
from Yahoo. Layouts and the watchlist are stored per account on the server
and restore after sign-in; every layout edit auto-saves.

## Closed candles only

Every script run -- indicators, strategies, the debugger and the server-side
script-alert evaluator -- is fed completed bars only. The currently forming
bar is excluded from runs, so a signal can only trigger once its bar has
closed, and strategy entries and exits fill at the next bar's open. Nothing
repaints: a value or signal shown for a bar never changes afterwards.

## Commands

| Command                      | What it does                                                                                                                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm run typecheck`          | `tsc` (server) + `vue-tsc` (web), both strict.                                                                                                                             |
| `pnpm run lint`               | ESLint (correctness) + Prettier `--check` (formatting).                                                                                                                    |
| `pnpm run format`             | Prettier `--write`.                                                                                                                                                        |
| `pnpm test`                   | Vitest: the full suite in `tests/` -- candle/layout contracts, adapters, the Pine engine and debugger, the strategy tester, guest workspace, alerts, shares, MCP services. |
| `pnpm run build:web`          | Vite production build into `dist/`.                                                                                                                                        |
| `pnpm run build:server`       | SWC emit into `dist-server/`.                                                                                                                                              |
| `pnpm run db:migrate`         | Apply migrations with the TypeORM CLI (the server also migrates at startup).                                                                                               |
| `pnpm run db:migrations:show` | List applied and pending migrations (TypeORM CLI, same data source).                                                                                                       |

## Layout

```
apps/web/          the Vue app: views (chart, alerts, results, MCP access, share, feedback inbox), components, stores, the Pine worker engine under src/pine/, guest workspace, i18n (en/de)
apps/server/       the API server: config, db (entities, client, migrations -- forward-only, never edited after apply), auth (tokens, refresh, password reset), mail, data (adapters, candle/funding stores, live stream, alert evaluators), workspace (layouts, drawings, watchlist, scripts + grants, shares, alerts, feedback), the in-process MCP services under src/mcp/, api
packages/shared/   the frozen candle format + the API wire contract (api-types, layout, alert, results, drawing), imported by both apps as @dachart/shared
tests/             Vitest checks beside the contract they pin, run from the workspace root
mcp/               the standalone MCP server package (own README and registry runbook, linked above)
```

The workspace installs with pnpm's hoisted linker (see `.npmrc`): the
built server runs from the root (`dist-server/server/main.js`) and
resolves the flat root `node_modules`, while each package still
declares exactly the dependencies it uses and cross-app imports are
rejected by `tests/package-boundaries.test.ts`.

## API

All routes live under `/api/v1` and answer errors as RFC 7807 problem
JSON. Market data is public (it relays upstream exchange and Yahoo data,
and guests use it); workspace routes need a session; the `/api/v1/mcp/*`
action routes and the read endpoints listed in the MCP README accept an
API token instead.

| Area          | Routes                                                                                                                                                                                                                                                                                             |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth          | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/password-reset/request`, `POST /auth/password-reset/confirm`                                                                                                                     |
| Market data   | `GET /candles/crypto` (`end` pages backwards for backfill), `GET /candles/stock`, `GET /funding/crypto`, `GET /symbols/search`, `WS /stream` (`subscribe`/`unsubscribe` per symbol, timeframe and source)                                                                                          |
| Layouts       | `GET/POST /layouts`, `PUT/DELETE /layouts/:id`, `GET/PUT /layouts/:id/drawings`, `POST/GET /layouts/:id/shares`, `DELETE /layouts/:id/shares/:shareId`, `PUT /layouts/:id/share-snapshot`                                                                                                          |
| Public shares | `GET /shares/:token`, `GET /shares/:token/candles`                                                                                                                                                                                                                                                 |
| Scripts       | `GET/POST /scripts`, `PUT/DELETE /scripts/:id`, `POST/GET /scripts/:id/grants`, `DELETE /scripts/:id/grants/:grantId`, `GET /scripts/:id/access`                                                                                                                                                   |
| Watchlist     | `GET/POST /watchlist`, `DELETE /watchlist/:id` (duplicate add: 409)                                                                                                                                                                                                                                |
| Alerts        | `GET/POST /alerts`, `PATCH/DELETE /alerts/:id`, `GET /alerts/:id/triggers`; script alerts: `GET /script-alerts/conditions`, `GET/POST /script-alerts`, `PATCH/DELETE /script-alerts/:id`, `GET /script-alerts/:id/triggers`                                                                        |
| Results       | `POST/GET /results`, `GET/DELETE /results/:id`, `POST/GET /series-plots`, `GET /series-plots/:id`                                                                                                                                                                                                  |
| API tokens    | `POST/GET /api-tokens`, `DELETE /api-tokens/:id`                                                                                                                                                                                                                                                   |
| Feedback      | `POST /feedback`, `GET /feedback` (admin accounts only)                                                                                                                                                                                                                                            |
| MCP actions   | `POST /mcp/open-chart`, `POST /mcp/drawings`, `POST /mcp/watchlist`, `POST/DELETE /mcp/scripts`, `POST/GET /mcp/layouts`, `GET /mcp/layouts/:id`, `POST /mcp/layout-studies`, `POST /mcp/layout-studies/remove`, `POST /mcp/layout-pane-symbol`, `GET /pending-view`, `POST /pending-view/consume` |
| Health        | `GET /health`                                                                                                                                                                                                                                                                                      |

## Notes

- The access token is held in memory in the web app only; the refresh
  cookie restores the session after a reload. Logging out revokes the
  refresh session.
- The browser's live stream does not auto-reconnect: if the socket drops,
  the pane shows the stream as closed until the view reloads. (The
  server's upstream venue connections do reconnect on their own.)
- The watchlist shows no live prices by design (the candle store's
  freshness semantics make per-item quotes unreliable).
- Exchanges without a CCXT Pro class cannot stream; their history still
  loads, and the stream answers "not available" for them.
