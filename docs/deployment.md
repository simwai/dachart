# Deployment

DaChart ships two standard ways to run it yourself: Docker Compose
(containers) and PM2 (plain Node processes). Both run the same two
services:

| Service       | What it is                              | Port (default) |
| ------------- | --------------------------------------- | -------------- |
| DaChart app   | API server; the web app is static files | 8787 (API)     |
| Paper service | Paper-trading engine (optional)         | 8791           |

The web app itself is a static build (`dist/`). Under Compose an
nginx service serves it and proxies `/api` to the app; under PM2 you
serve `dist/` with any static file server or reverse proxy you
already run (the hosted deployment uses nginx the same way).

## Prerequisites

- Docker path: Docker with the Compose plugin. Nothing else — the
  image builds everything, including the native modules.
- PM2 path: Node.js 22, a C++ toolchain and Python 3 for the native
  modules (`better-sqlite3` compiles from source at install time),
  and PM2 (`npm install -g pm2`).

## Configuration

Both paths read the same `.env` file:

```bash
cp .env.example .env
```

Set at least `DACHART_JWT_SECRET` (32+ characters). Every setting is
documented in `.env.example`; the README's Configuration table covers
the same list. Startup validates the configuration and exits with
the offending setting named when something required is missing.

Two settings are pinned by the deployment files themselves, so they
cannot drift from the data volume: under Compose the databases
always live at `/app/data/` inside the `dachart-data` volume, and
under PM2 the paper database defaults to `file:data/paper.db`.

## Docker Compose

```bash
docker compose up -d          # app + web
docker compose --profile paper up -d   # add the paper service
```

Open http://localhost:8080 (set `DACHART_WEB_PORT` in `.env` to
publish on another port). The app service must pass its healthcheck
(`/api/v1/health`) before the web service starts.

- Data: the named volume `dachart-data` holds both SQLite databases.
  Back it up by copying the volume's files while the stack is
  stopped (`docker compose down`, then copy, then `up` again); the
  databases are plain SQLite files.
- Update: `git pull`, then `docker compose up -d --build`.
  Migrations run automatically at app start.
- Logs: `docker compose logs -f app` (or `paper`).

## PM2

```bash
corepack pnpm install --frozen-lockfile
corepack pnpm run build:web
corepack pnpm run build:server
cp .env.example .env   # and fill it in
pm2 start ecosystem.config.cjs
pm2 save               # keep the processes across pm2 restarts
```

The ecosystem file (`ecosystem.config.cjs`) starts both services
with the settings the hosted systemd units use: restart on failure
after 3 seconds, a 1G memory ceiling per service, logs under
`logs/`. Each process loads `.env` itself (Node's `--env-file`), so
no setting is duplicated in the ecosystem file — and a missing
`.env` fails loudly at start instead of running unconfigured.

Serve the web app by pointing your reverse proxy at `dist/` for
static files and at the app port (8787) for `/api` — including a
websocket upgrade on `/api/v1/stream`. `deploy/nginx-selfhost.conf`
is a working example (it is the same file the Docker web image
uses).

- Data: the databases live under `data/` next to the checkout
  (`DACHART_DB_URL`, `DACHART_PAPER_DB_URL`). Back up those files
  while the services are stopped (`pm2 stop all`).
- Update: `git pull && corepack pnpm install --frozen-lockfile &&
  corepack pnpm run build:web && corepack pnpm run build:server &&
  pm2 restart ecosystem.config.cjs`. Migrations run automatically at
  app start.

## What stays manual

- TLS: terminate HTTPS at your own reverse proxy (or extend the
  Compose web service). Set `DACHART_PUBLIC_BASE_URL` to the public
  origin so share and password-reset links are built on it.
- Outgoing mail for password resets needs the `DACHART_SMTP_*`
  settings; without them, reset links are written to the app log.
- The first account is created in the app itself (register); there
  is no seeded admin.
