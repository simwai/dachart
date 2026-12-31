# 04-deployment-and-ops

The runbook: how DaChart is run, by self-hosters and by the hosted
deployment. It replaces the former `docs/deployment.md`; its
self-host content is carried over and corrected, and the hosted
release flow (which the old document did not describe) is documented
from `deploy/dachart-deploy.sh`.

## 1. The services

| Service       | What it is                                              | Port (default)              |
| ------------- | ------------------------------------------------------- | --------------------------- |
| DaChart app   | API server; the web app is static files it sits next to | 8787 (`DACHART_PORT`)       |
| Paper service | Paper-trading engine (optional)                         | 8791 (`DACHART_PAPER_PORT`) |

The web app is a static build (`dist/`). A reverse proxy serves it
and proxies `/api` (including the websocket upgrade on
`/api/v1/stream`) to the app port. `deploy/nginx-selfhost.conf` is a
working example; the Docker web image uses the same file.

## 2. Configuration

Secrets come from the environment only. Copy the example and fill it
in:

```bash
cp .env.example .env
```

| Setting                                       | Required | Default                   | Meaning                                                                                                                        |
| --------------------------------------------- | -------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `DACHART_JWT_SECRET`                          | yes      | none                      | JWT signing secret, min 32 characters.                                                                                         |
| `DACHART_PORT`                                | no       | `8787`                    | API server port.                                                                                                               |
| `DACHART_DB_URL`                              | no       | `file:data/dachart.db`    | SQLite location: `file:<path>` for a file, `:memory:` for a throwaway in-memory store.                                         |
| `DACHART_PAPER_PORT`                          | no       | `8791`                    | Paper service port.                                                                                                            |
| `DACHART_PAPER_DB_URL`                        | no       | `file:data/paper.db`      | Paper service SQLite location.                                                                                                 |
| `DACHART_BYBIT_HOSTNAME`                      | no       | `bybit.com`               | Bybit REST host. Use `manepa.jp` where `api.bybit.com` is geo-blocked (the mirror serves the identical v5 API).                |
| `DACHART_BINANCE_HOSTNAME`                    | no       | `data-api.binance.vision` | Binance public-data host (the main host refuses some locations with HTTP 451; the public-data host serves the same spot data). |
| `DACHART_PUBLIC_BASE_URL`                     | no       | request origin            | Public origin the app is reached at; share links and password-reset links are built on it.                                     |
| `DACHART_ADMIN_EMAILS`                        | no       | none                      | Comma-separated account emails allowed to read the feedback inbox in the app.                                                  |
| `DACHART_SMTP_HOST`                           | no       | none                      | Outgoing mail server for password resets. Without a host no mail is sent; reset links are written to the server log instead.   |
| `DACHART_SMTP_PORT`                           | no       | `587`                     | SMTP port (465 implies TLS; `DACHART_SMTP_SECURE=true/false` overrides).                                                       |
| `DACHART_SMTP_USER` / `DACHART_SMTP_PASSWORD` | no       | none                      | SMTP credentials.                                                                                                              |
| `DACHART_MAIL_FROM`                           | no       | none                      | Sender address for reset mail; host and sender are both required for delivery.                                                 |
| `VITE_UMAMI_WEBSITE_ID`                       | no       | none                      | Build-time: the Umami website id baked into the web app's tracker tag. Empty disables the tag's target.                        |
| `HTTPS_PROXY` / `HTTP_PROXY`                  | no       | none                      | Egress proxy for the data adapters, honoured when set.                                                                         |

Startup validates the configuration before anything else: a missing
or malformed required setting exits non-zero and names the setting.

Two settings are pinned by the deployment files themselves: under
Compose the databases always live at `/app/data/` inside the
`dachart-data` volume, and the hosted paper unit sets its database
path explicitly (see section 5).

## 3. Self-host with Docker Compose

Prerequisite: Docker with the Compose plugin. The images
(`node:22-bookworm`) build everything, including the native modules.

```bash
docker compose up -d                    # app + web
docker compose --profile paper up -d    # add the paper service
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

## 4. Self-host with PM2

Prerequisites: Node.js 22, a C++ toolchain and Python 3 for the
native modules (`better-sqlite3` compiles from source at install
time), and PM2 (`npm install -g pm2`).

```bash
corepack pnpm install --frozen-lockfile
corepack pnpm run build:web
corepack pnpm run build:server
cp .env.example .env   # and fill it in
pm2 start ecosystem.config.cjs
pm2 save               # keep the processes across pm2 restarts
```

The ecosystem file starts both services with the settings the hosted
systemd units use: restart on failure after 3 seconds, a 1G memory
ceiling per service, logs under `logs/`. Each process loads `.env`
itself (Node's `--env-file`), so no setting is duplicated in the
ecosystem file, and a missing `.env` fails loudly at start instead
of running unconfigured.

- Data: the databases live under `data/` next to the checkout
  (`DACHART_DB_URL`, `DACHART_PAPER_DB_URL`). Back up those files
  while the services are stopped (`pm2 stop all`).
- Update: `git pull && corepack pnpm install --frozen-lockfile &&
corepack pnpm run build:web && corepack pnpm run build:server &&
pm2 restart ecosystem.config.cjs`. Migrations run automatically
  at app start.

## 5. The hosted deployment (Server 1)

The hosted deployment does not use Compose or PM2. It builds on
Server 1 and activates immutable release directories, through
`deploy/dachart-deploy.sh` (run as user `muse` on Server 1;
privileged steps go through `sudo -n`).

| Target  | Root                       | Service           | Active release named by       |
| ------- | -------------------------- | ----------------- | ----------------------------- |
| staging | `/var/www/dachart-staging` | `dachart-staging` | the `current` symlink         |
| prod    | `/var/www/dachart-app`     | `dachart`         | the unit's `WorkingDirectory` |

The paper service runs under `deploy/dachart-paper.service`
(port 8791, its own database under the staging root's `data/`).

Commands:

```bash
deploy/dachart-deploy.sh deploy   <staging|prod> <source_dir> [release_id]
deploy/dachart-deploy.sh build    <staging|prod> <source_dir> [release_id]
deploy/dachart-deploy.sh check    <release_dir>
deploy/dachart-deploy.sh activate <staging|prod> <release_id>
deploy/dachart-deploy.sh promote  <release_id>     # staging release -> prod
deploy/dachart-deploy.sh rollback <staging|prod>
```

How a release flows:

1. **Build** copies the source into `releases/<release_id>` under
   the target root, installs with the pinned pnpm
   (`--frozen-lockfile`, packages copied out of the store, never
   hardlinked), rebuilds `better-sqlite3` from source with gcc-10,
   and builds shared, server and web (base `/app/`).
2. **Check** is the hard gate, run at build time and again
   immediately before every activation: the built
   `better-sqlite3` binary's newest required GLIBC symbol must be at
   most `GLIBC_2.31` (Ubuntu 20.04 on Server 1), and the binary must
   load and answer a query on this machine. A release that fails
   here is never activated. This gate exists because a prebuilt
   binary requiring GLIBC_2.33 reached production on 2026-12-29 and
   the API could not start.
3. **Activate** syncs the web build into the webroot (the previous
   webroot is kept as `webroot/app-backup-<release_id>`), points the
   target at the release, restarts the service, and runs
   `deploy/dachart-smoke.sh`. A failed smoke rolls back to the
   previously active release automatically.
4. **Promote** copies a staging release directory to the prod root
   unchanged, re-checks it, and activates it there. Production never
   runs a build that staging did not run first.

Rollback caveat: the bare `rollback` command picks the newest
release by reverse name sort other than the current one, which is
only the right release when release ids sort chronologically. Name
the release instead: `activate prod <release_id>` re-checks and
activates exactly that release, with the same smoke and automatic
fallback. The previous production webroot also survives as
`webroot/app-backup-<release_id>` for a web-only revert.

Runtime on Server 1 is the Plesk Node 22 tree (`/opt/plesk/node/22`);
the Docker images and the hosted build agree on Node 22, while the
repo's type packages target Node 24.

## 6. Analytics (Umami)

The web build carries the Umami tracker tag with the website id
from `VITE_UMAMI_WEBSITE_ID` at build time, served under the neutral
`/assets` prefix and proxied to the self-hosted Umami instance.

- Production website id: `7c897215-dc37-4a11-a384-149e29865b21`
  (pinned in `.env.production`).
- Staging website id: `f69dd7bf-eb30-4138-a8c2-5af887ce9f9f`
  (passed as a build-time override for staging builds).

A staging build promoted without the production id would report
production traffic into the staging website; the id in the built
`dist/index.html` is part of the pre-promotion check.

## 7. What stays manual

- TLS: terminate HTTPS at your own reverse proxy (or extend the
  Compose web service). Set `DACHART_PUBLIC_BASE_URL` to the public
  origin so share and password-reset links are built on it.
- Outgoing mail for password resets needs the `DACHART_SMTP_*`
  settings; without them, reset links are written to the app log.
- The first account is created in the app itself (register); there
  is no seeded admin.
