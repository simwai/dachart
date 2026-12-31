// PM2 ecosystem for running DaChart without containers
// (docs/dev/04-deployment-and-ops.md). Build first (corepack pnpm install
// --frozen-lockfile && corepack pnpm run build:web && corepack pnpm
// run build:server), copy .env.example to .env and fill it in,
// then: pm2 start ecosystem.config.cjs
//
// The restart and memory settings mirror the systemd units the
// hosted deployment runs: restart on failure after 3s, and a 1G
// memory ceiling per service.
// Settings come from the deployment's .env, never from this file,
// so the same ecosystem file serves every environment. Node loads
// the file itself (--env-file, resolved against each app's cwd):
// PM2's own env_file option is not applied reliably across PM2
// versions, and a missing .env then fails loudly at start instead
// of the services running unconfigured.
module.exports = {
  apps: [
    {
      name: 'dachart',
      script: 'dist-server/server/main.js',
      cwd: __dirname,
      node_args: '--env-file=.env',
      env: {
        NODE_ENV: 'production',
      },
      autorestart: true,
      restart_delay: 3000,
      max_memory_restart: '1G',
      watch: false,
      out_file: 'logs/dachart-out.log',
      error_file: 'logs/dachart-error.log',
      merge_logs: true,
      time: true,
    },
    {
      name: 'dachart-paper',
      script: 'dist-server/server/paper/paper-main.js',
      cwd: __dirname,
      node_args: '--env-file=.env',
      env: {
        NODE_ENV: 'production',
        DACHART_PAPER_PORT: '8791',
        DACHART_PAPER_DB_URL: 'file:data/paper.db',
      },
      autorestart: true,
      restart_delay: 3000,
      max_memory_restart: '1G',
      watch: false,
      out_file: 'logs/dachart-paper-out.log',
      error_file: 'logs/dachart-paper-error.log',
      merge_logs: true,
      time: true,
    },
  ],
}
