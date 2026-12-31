<p align="center">
  <img src="docs/assets/readme-header.svg" alt="DaChart" width="100%">
</p>

# DaChart

TradingView-style charting workstation: multi-pane charts, a Pine
script editor with debugger and strategy tester, walk-forward
optimisation, drawings, alerts, bar replay, paper trading and share
links. It runs as a guest workspace in the browser with no account,
or with an account whose layouts, scripts and watchlist live on the
server.

DaChart is charting and testing software. It has no broker
connection and never places a real order. Backtests run on closed
candles only, under the execution model stated in the user guide;
nothing in DaChart is a recommendation to trade, and no result in it
is a promise about future trading.

## Go To

| Document                                                                                              | What it covers                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [QUICKSTART](QUICKSTART.md)                                                                           | Run DaChart locally for development, or self-host it.                                                                                                                                          |
| [SYSTEM_OVERVIEW](SYSTEM_OVERVIEW.md)                                                                 | What the system is, what it does end to end, and where its limits are.                                                                                                                         |
| [ARCHITECTURE](ARCHITECTURE.md)                                                                       | Packages, dependency rules, the wire contract and the API surface.                                                                                                                             |
| [User guide (EN)](user-guide/user-guide.en.md) / [Benutzerhandbuch (DE)](user-guide/user-guide.de.md) | How to use DaChart, the execution model, walk-forward optimisation, the STERN definition and the Pine limitations. The in-app documentation page renders these files, so the two cannot drift. |
| [GLOSSARY](GLOSSARY.md)                                                                               | The project's own terms: pane, study, fold, share snapshot, STERN.                                                                                                                             |
| [Module map](docs/dev/01-module-map.md)                                                               | Every package and directory, and what belongs in it.                                                                                                                                           |
| [Result idiom and gates](docs/dev/02-result-idiom-and-gates.md)                                       | How errors flow, and the two gates that enforce the idiom and the package boundaries.                                                                                                          |
| [Closed-candle implementation](docs/dev/03-closed-candle-implementation.md)                           | Where the closed-candle rule is enforced in code.                                                                                                                                              |
| [Deployment and ops runbook](docs/dev/04-deployment-and-ops.md)                                       | Self-hosting (Docker, PM2), the hosted release flow, rollback, configuration.                                                                                                                  |
| [Testing and verification](docs/dev/05-testing-and-verification.md)                                   | The suite, the gates inside it, and what a change must run.                                                                                                                                    |
| [License](LICENSE)                                                                                    | AGPL-3.0.                                                                                                                                                                                      |

## Quickstart

```bash
corepack pnpm install
cp .env.example .env   # set DACHART_JWT_SECRET (32+ characters)
corepack pnpm run dev:server   # API on :8787, migrations apply at start
corepack pnpm run dev:web      # web app on :5173, /api proxied to the API
```

Open http://localhost:5173. The workspace loads immediately as a
guest; registering an account moves the guest workspace into it.
[QUICKSTART](QUICKSTART.md) has the full version, including
self-hosting.

## Commands

| Command                       | What it does                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------- |
| `pnpm run typecheck`          | `tsc` (shared, server) and `vue-tsc` (web), all strict.                      |
| `pnpm run lint`               | ESLint plus Prettier `--check`.                                              |
| `pnpm run format`             | Prettier `--write`.                                                          |
| `pnpm test`                   | Vitest: the full suite in `tests/`, including the idiom and boundary gates.  |
| `pnpm run build:web`          | Vite production build into `dist/`.                                          |
| `pnpm run build:server`       | Shared and server build into `dist-server/`.                                 |
| `pnpm run db:migrate`         | Apply migrations with the TypeORM CLI (the server also migrates at startup). |
| `pnpm run db:migrations:show` | List applied and pending migrations.                                         |

## Layout

```
apps/web/          the Vue app (@dachart/web)
apps/server/       the API server and the paper service (@dachart/server)
packages/shared/   the frozen candle format and the API wire contract (@dachart/shared)
tests/             the Vitest suite, run from the workspace root
user-guide/        the user guides (EN, DE); the in-app docs page renders them
docs/dev/          the numbered developer documents
deploy/            the hosted deployment scripts and service units
```

The workspace installs with pnpm's hoisted linker (see `.npmrc`):
the built server runs from the root (`dist-server/server/main.js`)
and resolves the flat root `node_modules`, while each package still
declares exactly the dependencies it uses and cross-app imports are
rejected by `tests/package-boundaries.test.ts`.
