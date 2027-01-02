import { ok, type Result } from 'super-result'
import { describe, expect, it } from 'vitest'

import { createApiContainer } from '../apps/server/src/composition-root.js'
import { FUNDING_SOURCES as FUNDING_SOURCES_TOKEN } from '../apps/server/src/composition-tokens.js'
import { createDatabase, migrateDatabase } from '../apps/server/src/db/client.js'
import { type FundingDataSource } from '../apps/server/src/data/funding-data-source.interface.js'
import { FundingStore } from '../apps/server/src/data/funding-store.js'
import type { ServerConfig } from '../apps/server/src/server-config.interface.js'
import { type FundingRatePoint } from '../packages/shared/src/api-types.js'
import { FUNDING_SOURCES } from '../packages/shared/src/candle-helpers.js'
import type { CandleSource } from '../packages/shared/src/candle-source.type.js'

function testConfig(): ServerConfig {
  return {
    port: 0,
    jwtSecret: 'funding-sources-test-secret',
    dbUrl: 'file::memory:?cache=shared',
    bybitHostname: 'api.bybit.com',
    binanceHostname: 'data-api.binance.vision',
    httpsProxy: undefined,
    publicBaseUrl: 'http://localhost',
    adminEmails: [],
    smtp: undefined,
    mailFrom: undefined,
  }
}

// Simon's directive (2027-01-02): funding from every futures
// exchange, each symbol priced from its own exchange's settled
// history. These tests pin the registration that makes that true —
// and the one deliberate exclusion. Bitfinex serves no settled
// funding series anywhere (its derivatives status history is a
// snapshot stream), so it must stay unregistered: registering it
// would price Bitfinex trades from minute snapshots summed as
// settlements.
describe('funding source registration', () => {
  it('registers exactly the venues with real settled funding history', async () => {
    const db = createDatabase('file::memory:?cache=shared')
    await migrateDatabase(db)
    const child = createApiContainer(db, testConfig())

    const sources = child.resolve(FUNDING_SOURCES_TOKEN)

    expect(Object.keys(sources).sort()).toEqual([
      'binance',
      'bitget',
      'bybit',
      'gate',
      'krakenfutures',
      'okx',
    ])
    expect(sources['bitfinex']).toBeUndefined()
  })

  it('keeps the client funding gate list identical to the server registration', () => {
    expect([...FUNDING_SOURCES].sort()).toEqual([
      'binance',
      'bitget',
      'bybit',
      'gate',
      'krakenfutures',
      'okx',
    ])
  })
})

describe('FundingStore source isolation', () => {
  function fakeSource(points: readonly FundingRatePoint[]): FundingDataSource {
    return {
      fetchFundingHistory: async (): Promise<Result<readonly FundingRatePoint[], Error>> =>
        ok(points),
    }
  }

  it('never serves one exchange the rates of another for the same symbol', async () => {
    const db = createDatabase('file::memory:?cache=shared')
    await migrateDatabase(db)
    const bybitPoints: FundingRatePoint[] = [{ timeMs: 10, rate: 0.001 }]
    const binancePoints: FundingRatePoint[] = [{ timeMs: 10, rate: 0.0002 }]
    const store = new FundingStore(db, {
      bybit: fakeSource(bybitPoints),
      binance: fakeSource(binancePoints),
    })

    const bybit = await store.history('BTC/USDT:USDT', 0, 100, 'bybit')
    const binance = await store.history('BTC/USDT:USDT', 0, 100, 'binance')

    expect(bybit.ok && bybit.value).toEqual(bybitPoints)
    expect(binance.ok && binance.value).toEqual(binancePoints)
  })

  it('fails the request for a source with no registered feed', async () => {
    const db = createDatabase('file::memory:?cache=shared')
    await migrateDatabase(db)
    const store = new FundingStore(db, { bybit: fakeSource([]) })

    const result = await store.history('BTC/USD:USD', 0, 100, 'bitfinex' as CandleSource)

    expect(result.ok).toBe(false)
  })
})
