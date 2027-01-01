// The paper service's composition root. It is its own process on
// purpose: a pathological user script must be able to degrade paper
// trading without ever taking the chart API down with it. Startup
// order mirrors the API's — configuration validates before any side
// effect, and both databases migrate before traffic is accepted.
import 'reflect-metadata'

import { serve } from '@hono/node-server'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { ok } from 'super-result'

import { createDatabase, migrateDatabase } from '../db/client.js'
import { BybitAdapter } from '../data/bybit-adapter.js'
import { CandleStore } from '../data/candle-store.js'
import { CcxtAdapter } from '../data/ccxt-adapter.js'
import { CcxtExchangeRegistry } from '../data/ccxt-exchange-registry.js'
import { FundingStore } from '../data/funding-store.js'
import { type FundingDataSource } from '../data/funding-data-source.interface.js'
import { PineHostDataService } from '../data/pine-host-data-service.js'
import { YahooAdapter } from '../data/yahoo-adapter.js'
import { ScriptService } from '../workspace/script-service.js'
import { loadPaperConfig } from './load-paper-config.js'
import { createPaperDatabase, migratePaperDatabase } from './paper-db.js'
import { PaperEvaluator } from './paper-evaluator.js'
import { createPaperApp } from './paper-http.js'
import { PaperService } from './paper-service.js'
import { closedSeries } from '@dachart/shared/alert.js'
import { timeframeMs } from '@dachart/shared/candle-helpers.js'
import { type CandleSource } from '@dachart/shared/candle-schemas.js'

const SHUTDOWN_TIMEOUT_MS = 5_000

async function start(): Promise<void> {
  const config = loadPaperConfig()
  const startedAtMs = Date.now()

  if (config.dbUrl.startsWith('file:')) {
    mkdirSync(dirname(config.dbUrl.slice('file:'.length)), { recursive: true })
  }
  if (config.server.dbUrl.startsWith('file:')) {
    mkdirSync(dirname(config.server.dbUrl.slice('file:'.length)), { recursive: true })
  }
  const paperDb = createPaperDatabase(config.dbUrl)
  await migratePaperDatabase(paperDb)
  const db = createDatabase(config.server.dbUrl)
  await migrateDatabase(db)

  // The market-data wiring mirrors the API process's (main.ts): the
  // adapters and registry hold process-local caches and verified
  // spans, so each process builds its own set rather than sharing one.
  const bybit = new BybitAdapter({
    hostname: config.server.bybitHostname,
    httpsProxy: config.server.httpsProxy,
  })
  const yahoo = new YahooAdapter()
  const pinnedExchangeIds: readonly string[] = [
    'binance',
    'bitget',
    'gate',
    'bitfinex',
    'kraken',
    'krakenfutures',
    'okx',
  ]
  const ccxtAdapters = pinnedExchangeIds.map(
    (exchangeId) =>
      new CcxtAdapter({
        exchangeId,
        httpsProxy: config.server.httpsProxy,
        spotApiUrl:
          exchangeId === 'binance' ? `https://${config.server.binanceHostname}/api/v3` : undefined,
      }),
  )
  const registry = new CcxtExchangeRegistry({
    httpsProxy: config.server.httpsProxy,
    pinnedAdapters: ccxtAdapters,
  })
  const candleStore = new CandleStore(db, bybit, yahoo, ccxtAdapters, (source) =>
    registry.adapterFor(source),
  )
  const fundingSources: Partial<Record<CandleSource, FundingDataSource>> = { bybit }
  for (const exchangeId of ['bitget', 'gate', 'bitfinex', 'krakenfutures', 'okx'] as const) {
    const adapter = registry.adapterFor(exchangeId)
    if (adapter !== undefined) {
      fundingSources[exchangeId] = adapter
    }
  }
  const fundingStore = new FundingStore(db, fundingSources)

  const scriptService = new ScriptService(db)
  const service = new PaperService(
    paperDb,
    {
      async getScript(userId, scriptId) {
        const script = await scriptService.getById(userId, scriptId)
        if (!script.ok) {
          return script
        }
        return ok({ name: script.value.name, source: script.value.source })
      },
    },
    {
      maxRunningPerUser: config.maxRunningPerUser,
      maxInstancesPerUser: config.maxInstancesPerUser,
      maxRunningGlobal: config.maxRunningGlobal,
      warmupBars: config.warmupBars,
    },
    {
      // The start-time watermark (spec §4.3): the latest bar the
      // market has already closed when the instance starts.
      async latestClosedBarMs(target) {
        const step = timeframeMs(target.timeframe)
        if (step === undefined) {
          return null
        }
        const history = await candleStore.cryptoHistory(
          target.symbolId,
          target.timeframe,
          2,
          target.source as CandleSource,
        )
        if (!history.ok) {
          return null
        }
        const closed = closedSeries(history.value, step, Date.now())
        return closed[closed.length - 1]?.timeMs ?? null
      },
    },
  )
  const evaluator = new PaperEvaluator(
    service,
    candleStore,
    fundingStore,
    {
      tickMs: config.tickMs,
      warmupBars: config.warmupBars,
      maxRunMs: config.maxRunMs,
    },
    new PineHostDataService(candleStore),
  )

  const app = createPaperApp({ service, jwtSecret: config.server.jwtSecret, startedAtMs })
  const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
    process.stderr.write(`dachart paper listening on port ${info.port}\n`)
  })
  evaluator.start()

  let shuttingDown = false
  const shutdown = (signal: string): void => {
    if (shuttingDown) {
      return
    }
    shuttingDown = true
    evaluator.stop()
    const force = setTimeout(() => {
      process.stderr.write(`dachart paper shutdown timed out after ${signal}\n`)
      process.exit(1)
    }, SHUTDOWN_TIMEOUT_MS)
    server.close(() => {
      clearTimeout(force)
      process.stderr.write(`dachart paper stopped (${signal})\n`)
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
  process.stderr.write(`dachart paper failed to start: ${message}\n`)
  process.exit(1)
})
