# DaChart

Private TradingView-style workstation. This repository is Phase 1 of the
pre-project plan (`../PLAN.md`): skeleton, JWT auth, candle store, Bybit and
Yahoo data adapters, and one chart view with a live BTCUSDT panel and an AAPL
history panel.

## Stack

- **Server:** TypeScript (strict, ESM) on Node 24, standard-library HTTP,
  Drizzle ORM + libsql (SQLite file locally), JWT (jose, HS256, 15-minute
  access tokens), Argon2id password hashing (@node-rs/argon2).
- **Data:** CCXT for Bybit (REST history + Pro WebSocket live stream) and
  yahoo-finance2 v4 for stocks. Everything is normalised into one frozen
  candle format (`src/shared/candle.ts`) and cached in the candle store.
- **Web:** Vue 3 Composition API (`<script setup lang="ts">`), Pinia,
  Lightweight Charts v5, Vite.

## Configuration

Secrets come from the environment only. Copy the example and fill it in:

```bash
cp .env.example .env
```

| Setting                | Required | Default              | Meaning                                   |
| ---------------------- | -------- | -------------------- | ----------------------------------------- |
| `DACHART_JWT_SECRET`   | yes      | --                   | JWT signing secret, min 32 characters.    |
| `DACHART_PORT`         | no       | `8787`               | API server port.                          |
| `DACHART_DB_URL`       | no       | `file:data/dachart.db` | libsql URL.                             |
| `DACHART_BYBIT_HOSTNAME` | no    | `bybit.com`          | Bybit REST host. Use `manepa.jp` where `api.bybit.com` is geo-blocked (the mirror serves the identical v5 API). |
| `HTTPS_PROXY`          | no       | --                   | Egress proxy for the data adapters, honoured when set. |

Startup validates the configuration before anything else: a missing or
malformed required setting exits non-zero and names the setting.

## Run

```bash
npm install        # .npmrc already sets legacy-peer-deps (see the note there)
npm run dev:server # API on :8787 (migrations apply automatically at start)
npm run dev:web    # web app on :5173, /api proxied to the API server
```

Open http://localhost:5173, register an account, and the chart view loads:
BTCUSDT 1m streaming live from Bybit, AAPL daily history from Yahoo.

## Commands

| Command              | What it does                                            |
| -------------------- | ------------------------------------------------------- |
| `npm run typecheck`  | `tsc` (server) + `vue-tsc` (web), both strict.          |
| `npm run lint`       | ESLint (correctness) + Prettier `--check` (formatting). |
| `npm run format`     | Prettier `--write`.                                     |
| `npm test`           | Vitest: the shared candle-contract checks.              |
| `npm run build:web`  | Vite production build into `dist/`.                     |
| `npm run build:server` | `tsc` emit into `dist-server/`.                       |
| `npm run db:generate` | New forward-only migration from the schema.            |
| `npm run db:migrate` | Apply migrations with drizzle-kit (the server also migrates at startup). |

## Layout

```
src/shared/   the frozen candle format + the API wire contract
src/server/   config, db (schema/client), auth, data (adapters, store, stream), api
src/web/      Vue app: views, components, stores, api client
tests/        Vitest checks beside the contract they pin
drizzle/      generated migrations (forward-only, never edited after apply)
```

## Notes

- The access token is held in memory in the web app only; a page reload
  signs you out. Refresh tokens are a later phase.
- Phase 1 streams exactly one symbol/timeframe (BTCUSDT 1m) and chart panels
  for BTCUSDT + AAPL. Layouts, panes, watchlist, symbol search, the Pine
  runtime and the drawing layer arrive in Phases 2-5 (see `../PLAN.md`).
