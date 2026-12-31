# QUICKSTART

Two ways in: develop DaChart, or run your own deployment. Both read
the same `.env` file; the full configuration table and the hosted
release flow are in the [deployment and ops runbook](docs/dev/04-deployment-and-ops.md).

## Develop

Prerequisites: Node.js 22 or newer, and pnpm through Corepack (the
repo pins `pnpm@10.34.10` in `package.json`; Corepack runs exactly
that version).

```bash
corepack pnpm install
cp .env.example .env   # set DACHART_JWT_SECRET (32+ characters)
corepack pnpm run dev:server   # API on :8787, migrations apply at start
corepack pnpm run dev:web      # web app on :5173, /api proxied to the API
```

Open http://localhost:5173.

1. The workspace loads immediately as a guest. The default layout is
   BTCUSDT 1m streaming live from Bybit next to AAPL daily history
   from Yahoo.
2. Register an account in the app to move the guest workspace into
   it. Server-side features (alerts, share links, API tokens, paper
   trading) need the account.
3. Open the Pine editor, run a sample script, and open the strategy
   tester on it. The in-app documentation page renders the
   [user guide](user-guide/user-guide.en.md).

Before calling a change done:

```bash
corepack pnpm test          # full suite, including both gates
corepack pnpm run typecheck
corepack pnpm run lint
```

[Testing and verification](docs/dev/05-testing-and-verification.md)
states what each gate checks.

## Self-host

Docker Compose is the shortest path:

```bash
cp .env.example .env   # set DACHART_JWT_SECRET (32+ characters)
docker compose up -d            # app + web on http://localhost:8080
docker compose --profile paper up -d   # add the paper service
```

The PM2 path (plain Node processes, your own reverse proxy) and the
backup and update procedures are in the
[deployment and ops runbook](docs/dev/04-deployment-and-ops.md).

## Verify the install

- `GET http://localhost:8787/api/v1/health` answers
  `{"status":"ok"}`.
- Register an account in the app; there is no seeded admin.
- Run the sample strategy in the tester: the disclosure line under
  the result states the capital, size, commission and slippage the
  run used.
