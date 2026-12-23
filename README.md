# DaChart

Private TradingView-style workstation. Phase 1 (skeleton, JWT auth, candle
store, Bybit and Yahoo data adapters) and Phase 2 (chart core: multi-pane
layouts, Heikin Ashi, crosshair + data window, watchlist, symbol search, the
Tailwind + Phosphor design system) of the pre-project plan (`../PLAN.md`)
are implemented.

## Stack

- **Server:** TypeScript (strict, ESM) on Node 24, standard-library HTTP,
  TypeORM + better-sqlite3 (SQLite file locally), JWT (jose, HS256,
  15-minute access tokens), Argon2id password hashing (@node-rs/argon2).
- **Data:** CCXT for Bybit (REST history + Pro WebSocket live stream) and
  yahoo-finance2 v4 for stocks. Everything is normalised into one frozen
  candle format (`src/shared/candle.ts`) and cached in the candle store.
- **Web:** Vue 3 Composition API (`<script setup lang="ts">`), Pinia,
  Lightweight Charts v5, Vite, Tailwind CSS v4 and Phosphor icons. Own
  components only -- no component library. Design tokens are CSS variables
  (`src/web/styles.css`); every button carries a Phosphor icon.

## Configuration

Secrets come from the environment only. Copy the example and fill it in:

```bash
cp .env.example .env
```

| Setting                  | Required | Default                | Meaning                                                                                                         |
| ------------------------ | -------- | ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| `DACHART_JWT_SECRET`     | yes      | --                     | JWT signing secret, min 32 characters.                                                                          |
| `DACHART_PORT`           | no       | `8787`                 | API server port.                                                                                                |
| `DACHART_DB_URL`         | no       | `file:data/dachart.db` | SQLite location: `file:<path>` for a file, `:memory:` for a throwaway in-memory store.                          |
| `DACHART_BYBIT_HOSTNAME` | no       | `bybit.com`            | Bybit REST host. Use `manepa.jp` where `api.bybit.com` is geo-blocked (the mirror serves the identical v5 API). |
| `HTTPS_PROXY`            | no       | --                     | Egress proxy for the data adapters, honoured when set.                                                          |

Startup validates the configuration before anything else: a missing or
malformed required setting exits non-zero and names the setting.

## Run

```bash
npm install        # .npmrc already sets legacy-peer-deps (see the note there)
npm run dev:server # API on :8787 (migrations apply automatically at start)
npm run dev:web    # web app on :5173, /api proxied to the API server
```

Open http://localhost:5173, register an account, and the workspace loads
with the default layout (BTCUSDT 1m streaming live from Bybit next to AAPL
daily history from Yahoo). Layouts (1-4 panes, per-pane symbol, timeframe
and chart type) and the watchlist are stored per account on the server and
restore after a reload; every layout edit auto-saves.

## Commands

| Command                      | What it does                                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------------------------------ |
| `npm run typecheck`          | `tsc` (server) + `vue-tsc` (web), both strict.                                                         |
| `npm run lint`               | ESLint (correctness) + Prettier `--check` (formatting).                                                |
| `npm run format`             | Prettier `--write`.                                                                                    |
| `npm test`                   | Vitest: contract checks (candles, Heikin Ashi, layouts) + workspace service tests on in-memory SQLite. |
| `npm run build:web`          | Vite production build into `dist/`.                                                                    |
| `npm run build:server`       | `tsc` emit into `dist-server/`.                                                                        |
| `npm run db:migrate`         | Apply migrations with the TypeORM CLI (the server also migrates at startup).                           |
| `npm run db:migrations:show` | List applied and pending migrations (TypeORM CLI, same data source).                                   |

## Layout

```
src/shared/   the frozen candle format + the API wire contract
src/server/   config, db (entities, client, migrations -- forward-only, never edited after apply), auth, data (adapters, store, stream), workspace (layouts, watchlist), api
src/web/      Vue app: views, components, stores, api client
tests/        Vitest checks beside the contract they pin
```

## Phase 2 endpoints

All behind the JWT, errors as RFC 7807 problem JSON:

| Route                         | What it does                                       |
| ----------------------------- | -------------------------------------------------- |
| `GET/POST /api/layouts`       | List the account's layouts / create one (201).     |
| `PUT/DELETE /api/layouts/:id` | Update / delete an own layout (delete: 204).       |
| `GET/POST /api/watchlist`     | List / add a watched symbol (duplicate add: 409).  |
| `DELETE /api/watchlist/:id`   | Remove an own watchlist entry (204).               |
| `GET /api/symbols/search?q=`  | Search Bybit perpetuals + Yahoo listings (max 20). |
| `WS /api/stream`              | `subscribe`/`unsubscribe` per (symbol, timeframe). |

## Notes

- The access token is held in memory in the web app only; a page reload
  signs you out. Layouts and the watchlist restore from the server after
  signing in again. Refresh tokens are a later phase.
- The live stream has no auto-reconnect yet: if the socket drops, reload
  the page. The watchlist shows no live prices by design (the candle
  store's freshness semantics make per-item quotes unreliable).
- The Pine runtime, debugger, drawings, alerts and replay arrive in
  Phases 3-5 (see `../PLAN.md`).
