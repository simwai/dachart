// Startup order is a constraint: configuration validates before any side
// effect, and migrations complete before the server accepts traffic.
import 'reflect-metadata'

import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

import { createApiServer } from './api/http-server.js'
import { createApiContainer, resolveApiDependencies } from './composition-root.js'
import { loadConfig } from './config.js'
import { createDatabase, migrateDatabase } from './db/client.js'
import { AlertEvaluator } from './data/alert-evaluator.js'
import { PineHostDataService } from './data/pine-host-data-service.js'
import { ScriptAlertEvaluator } from './data/script-alert-evaluator.js'
import { ScriptAlertRunner } from './data/script-alert-runner.js'

const SHUTDOWN_TIMEOUT_MS = 5_000

async function start(): Promise<void> {
  const config = loadConfig()

  if (config.dbUrl.startsWith('file:')) {
    mkdirSync(dirname(config.dbUrl.slice('file:'.length)), { recursive: true })
  }
  const db = createDatabase(config.dbUrl)
  await migrateDatabase(db)

  const apiContainer = createApiContainer(db, config)
  const deps = resolveApiDependencies(apiContainer, config)
  const scriptAlertRunner = apiContainer.resolve(ScriptAlertRunner)
  const alertEvaluator = new AlertEvaluator(deps.alertService, deps.candleStore)
  const scriptAlertEvaluator = new ScriptAlertEvaluator(
    deps.scriptAlertService,
    scriptAlertRunner,
    deps.candleStore,
    new PineHostDataService(deps.candleStore),
  )

  const server = createApiServer(deps)

  await new Promise<void>((resolve) => {
    server.listen(config.port, resolve)
  })
  process.stderr.write(`dachart api listening on port ${config.port}\n`)
  alertEvaluator.start()
  scriptAlertEvaluator.start()
  // Off the request path on purpose: the first search after a restart
  // must not pay the cold catalogue load (see SymbolSearchService).
  void deps.symbolSearchService.warmUp()

  let shuttingDown = false
  const shutdown = (signal: string): void => {
    if (shuttingDown) {
      return
    }
    shuttingDown = true
    alertEvaluator.stop()
    scriptAlertEvaluator.stop()
    const force = setTimeout(() => {
      process.stderr.write(`dachart api shutdown timed out after ${signal}\n`)
      process.exit(1)
    }, SHUTDOWN_TIMEOUT_MS)
    server.close(() => {
      clearTimeout(force)
      process.stderr.write(`dachart api stopped (${signal})\n`)
      process.exit(0)
    })
  }
  process.on('SIGINT', () => {
    shutdown('SIGINT')
  })
  process.on('SIGTERM', () => {
    shutdown('SIGTERM')
  })
}

start().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'unknown startup failure'
  process.stderr.write(`dachart api failed to start: ${message}\n`)
  process.exit(1)
})
