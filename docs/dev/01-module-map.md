# 01-module-map

Every package and directory in the monorepo, what belongs in it, and
what does not. The dependency rules between packages are in
[02-result-idiom-and-gates](02-result-idiom-and-gates.md); the
system-level picture is in [ARCHITECTURE](../../ARCHITECTURE.md).

## 1. `packages/shared` (@dachart/shared)

The contract layer. Everything both apps must agree on lives here
exactly once, as a Zod schema plus its inferred type, one exported
declaration per file.

- The frozen candle format and the timeframe ladder
  (`src/candle.interface.ts`), the Heikin Ashi and Renko transforms
  (`src/heikin-ashi.ts`, `src/renko.ts`).
- The layout, drawing and share-snapshot formats (`src/layout.ts`,
  `src/drawing.ts`, `src/share.ts`).
- The Pine run wire types the web worker and any server-side runner
  exchange (`src/pine-*.ts`, `src/pine.ts`).
- Strategy metrics: `src/strategy-metrics.interface.ts` computes the tester
  metric set, including Calmar and the signed STERN
  (`computeSternScore`, with the trade-count factor).
- The walk-forward methodology core (`src/wfo*.ts`): fold
  construction, space audit, scoring, tie-breaking, run records.
  This is the house research standard as code; the web panel is a
  shell around it.
- The stock score engine (`src/stock-score.ts`) and the paper
  trading wire types (`src/paper.ts`). (Both paths are in
  `packages/shared/src`; the web app's own stock helpers live in
  `apps/web/src/utils/stocks/`.)
- Alert types and limits (`src/alert.ts`, among them
  `MAX_ACTIVE_SCRIPT_ALERTS = 50`).

Shared imports nothing from an app. A type that only one app uses
does not belong here.

## 2. `apps/web` (@dachart/web)

The Vue 3 application. All Pine execution is client-side.

- `src/views/`: one view per surface (chart, alerts, results, MCP
  access, paper, share, feedback inbox, login, password reset, and
  the docs view, which renders `user-guide/user-guide.*.md` through
  `src/utils/docs/docs-render.ts`).
- `src/components/`: the chart pane, strategy tester, WFO panel,
  Pine editor, replay bar, fundamentals panel and stock score block.
- `src/stores/`: one Pinia store per domain (layout, market, pine,
  replay, alerts, paper, results, share, watchlist, auth, settings,
  fundamentals, stock score, ...). Stores own state; components do
  not pass mutations through props beyond one level.
- `src/pine/`: the Pine host around the OpenPineScript engine: the
  worker (`pine-worker.ts`), the editor session and debugger, the
  tester export, the WFO runner/executor/store under the shared
  methodology core, the sample scripts and the free pack
  (`src/pine/free-pack/` holds the author-port provenance copies;
  `sample-scripts.ts` is the catalogue).
- `src/guest/`: the guest workspace (local-storage stores shaped
  like the account workspace) and its migration into an account on
  first sign-in.
- `src/analytics.ts`: the Umami usage events, one typed module, the
  single source for event names.
- `src/utils/`: the app's loose helper modules, grouped by domain —
  `chart/` (scale, theme, screenshot and pane geometry), `format/`
  (time and alert labels), `stocks/` (fundamentals, stock score,
  ownership), `stern/`, `market/`, `browser/`, `docs/` and
  `examples/`. Pure helpers live here, never in components.
- `src/i18n/locales/{en,de}/`: one file per area; the parity test
  requires both locales to carry identical keys.

## 3. `apps/server` (@dachart/server)

Two processes from one package: the API server (`src/main.ts`) and
the paper service (`src/paper/paper-main.ts`).

- `src/config.ts`, `src/server-config.interface.ts`, `src/smtp-config.interface.ts`,
  `src/paper/paper-config.interface.ts`: Zod-validated environment
  configuration. Startup validates before any side effect; an
  invalid environment refuses to start and names the setting.
- `src/api/`: Hono routes as decorator-carrying controller classes
  under `src/api/controllers/`; the decorators record the route table
  as metadata (`src/api/routing/`), which startup scans and mounts
  (`src/api/routing/mount-routes.ts`). Controllers are instantiated
  lazily, on the first request for one of their routes.
- `src/auth/`: JWT access tokens (jose), rotating refresh sessions,
  password reset.
- `src/db/`: TypeORM entities, the client, and forward-only
  migrations (never edited after apply).
- `src/data/`: the market-data adapters (dedicated Bybit adapter, a
  Binance public-data host, the on-demand CCXT registry, Yahoo), the
  candle and funding stores, the live stream, and the two alert
  evaluators.
- `src/workspace/`: the account services (layouts, drawings,
  scripts and grants, shares, alerts, watchlist, results, feedback,
  API tokens).
- `src/mcp/`: the MCP services the action routes expose, consumed
  in-process. There is deliberately no separate MCP app package:
  the module imports server internals, and the standalone stdio MCP
  program is not part of this repository.
- `src/paper/`: the paper-trading engine, its execution adapter
  (next-bar-open entries, close-cross exits), funding booking and
  its own service entry point.
- `src/mail/`: outgoing mail for password resets (SMTP when
  configured, log lines otherwise).
- `src/http/http-problem.ts`, `src/http/problem-details.interface.ts`: the
  RFC 7807 problem shape every route answers errors with, as a value.

## 4. Root

- `tests/`: the Vitest suite, mirroring the contracts it pins,
  including the two gates (see
  [05-testing-and-verification](05-testing-and-verification.md)).
- `scripts/`: the routes-index generator and the paper benchmark.
- `deploy/`: `dachart-deploy.sh` (the hosted release flow),
  `dachart-smoke.sh`, `nginx-selfhost.conf`, `dachart-paper.service`.
- `user-guide/`: the user guides. They are product surface, not
  developer documentation: the in-app docs page renders them, and
  the suite pins their rendering.
- Root docs: [README](../../README.md) (hub),
  [QUICKSTART](../../QUICKSTART.md),
  [SYSTEM_OVERVIEW](../../SYSTEM_OVERVIEW.md),
  [ARCHITECTURE](../../ARCHITECTURE.md),
  [GLOSSARY](../../GLOSSARY.md).
