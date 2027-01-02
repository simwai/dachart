import { ok, type Result } from 'super-result'
import { describe, expect, it } from 'vitest'

import { type SymbolHit } from '../packages/shared/src/symbol-hit.interface.js'
import type { Candle } from '../packages/shared/src/candle.interface.js'
import type { CandleSource } from '../packages/shared/src/candle-schemas.js'
import type { MarketDataAdapter } from '../apps/server/src/data/market-data-adapter.interface.js'
import { rankSymbolHits } from '../apps/server/src/data/symbol-matching.js'
import { SymbolSearchService } from '../apps/server/src/data/symbol-search-service.js'

// The fixtures mirror the live catalogues' shapes: local sources
// label every hit as a pair and rank with the shared local ranking
// (what the Bybit/CCXT adapters do), the name source returns its
// remote order with company names as labels (what Yahoo does).
class FakeCatalogueAdapter implements MarketDataAdapter {
  readonly source: CandleSource
  private readonly _catalogue: readonly SymbolHit[]

  constructor(source: CandleSource, catalogue: readonly SymbolHit[]) {
    this.source = source
    this._catalogue = catalogue
  }

  async fetchCandles(): Promise<Result<readonly Candle[], Error>> {
    return ok([])
  }

  async searchSymbols(query: string, limit: number): Promise<Result<readonly SymbolHit[], Error>> {
    return ok(rankSymbolHits(this._catalogue, query).slice(0, limit))
  }
}

class FakeNameAdapter implements MarketDataAdapter {
  readonly source: CandleSource = 'yahoo'
  private readonly _hits: readonly SymbolHit[]

  constructor(hits: readonly SymbolHit[]) {
    this._hits = hits
  }

  async fetchCandles(): Promise<Result<readonly Candle[], Error>> {
    return ok([])
  }

  async searchSymbols(_query: string, limit: number): Promise<Result<readonly SymbolHit[], Error>> {
    return ok(this._hits.slice(0, limit))
  }
}

function pair(
  source: CandleSource,
  symbolId: string,
  base: string,
  kind: 'Spot' | 'Perpetual',
): { symbolId: string; source: CandleSource; label: string } {
  return { symbolId, source, label: `${base} / USDT · ${kind}` }
}

function stock(symbolId: string, label: string): SymbolHit {
  return { symbolId, source: 'yahoo', label }
}

async function searchFirst(
  service: SymbolSearchService,
  query: string,
): Promise<readonly SymbolHit[]> {
  const result = await service.search(query)
  expect(result.ok).toBe(true)
  if (!result.ok) {
    return []
  }
  return result.value
}

describe('SymbolSearchService company-name searches', () => {
  it('finds Apple Inc. by its company name despite the cross-exchange fuzzy flood', async () => {
    const bybit = new FakeCatalogueAdapter('bybit', [
      pair('bybit', 'APEUSDT', 'APE', 'Perpetual'),
      pair('bybit', 'AAPLUSDT', 'AAPL', 'Perpetual'),
      pair('bybit', 'APLDUSDT', 'APLD', 'Perpetual'),
      pair('bybit', 'APPUSDT', 'APP', 'Perpetual'),
    ])
    // Ten more exchanges listing the same fuzzy bases: with the name
    // source merged last and the result capped at 24, the flood alone
    // used to slice the one name hit off the list.
    const exchanges = Array.from({ length: 10 }, (_, index) => {
      const source = `ex${index + 1}`
      return new FakeCatalogueAdapter(source, [
        pair(source, 'APE/USDT', 'APE', 'Spot'),
        pair(source, 'APP/USDT:USDT', 'APP', 'Perpetual'),
        pair(source, 'ALE/USDT', 'ALE', 'Spot'),
      ])
    })
    const yahoo = new FakeNameAdapter([
      stock('AAPL', 'Apple Inc.'),
      stock('APLE', 'Apple Hospitality REIT, Inc.'),
    ])
    const service = new SymbolSearchService(bybit, yahoo, exchanges)

    const hits = await searchFirst(service, 'Apple')

    expect(hits.length).toBe(24)
    expect(hits[0]).toMatchObject({ symbolId: 'AAPL', source: 'yahoo' })
    // The other company the name genuinely leads with follows, ahead
    // of every fuzzy pair.
    expect(hits[1]).toMatchObject({ symbolId: 'APLE', source: 'yahoo' })
    expect(hits[2]?.source).not.toBe('yahoo')
  })

  it('finds Microsoft by name, primary listing before its foreign twin', async () => {
    const bybit = new FakeCatalogueAdapter('bybit', [
      pair('bybit', 'CROUSDT', 'CRO', 'Perpetual'),
      pair('bybit', 'COSTUSDT', 'COST', 'Perpetual'),
      pair('bybit', 'IOSTUSDT', 'IOST', 'Perpetual'),
      pair('bybit', 'MSFTUSDT', 'MSFT', 'Perpetual'),
    ])
    const yahoo = new FakeNameAdapter([
      stock('MSFT', 'Microsoft Corporation'),
      stock('MSF.DE', 'Microsoft Corporation'),
    ])
    const service = new SymbolSearchService(bybit, yahoo, [])

    const hits = await searchFirst(service, 'Microsoft')

    expect(hits[0]).toMatchObject({ symbolId: 'MSFT', source: 'yahoo' })
    expect(hits[1]).toMatchObject({ symbolId: 'MSF.DE', source: 'yahoo' })
  })

  it('ranks the named company above a symbol that spells the name exactly', async () => {
    const bybit = new FakeCatalogueAdapter('bybit', [
      pair('bybit', 'ELSAUSDT', 'ELSA', 'Perpetual'),
      pair('bybit', 'TSLAUSDT', 'TSLA', 'Perpetual'),
      pair('bybit', 'TSLLUSDT', 'TSLL', 'Perpetual'),
    ])
    const mexc = new FakeCatalogueAdapter('mexc', [
      pair('mexc', 'TESLA/USDT:USDT', 'TESLA', 'Perpetual'),
    ])
    const yahoo = new FakeNameAdapter([stock('TSLA', 'Tesla, Inc.')])
    const service = new SymbolSearchService(bybit, yahoo, [mexc])

    const hits = await searchFirst(service, 'Tesla')

    expect(hits[0]).toMatchObject({ symbolId: 'TSLA', source: 'yahoo' })
    expect(hits[1]).toMatchObject({ symbolId: 'TESLA/USDT:USDT', source: 'mexc' })
  })

  it('finds Micron Technology by its leading name word', async () => {
    const bybit = new FakeCatalogueAdapter('bybit', [
      pair('bybit', 'CROUSDT', 'CRO', 'Perpetual'),
      pair('bybit', 'MONUSDT', 'MON', 'Perpetual'),
    ])
    const yahoo = new FakeNameAdapter([
      stock('MU', 'Micron Technology, Inc.'),
      stock('MU.TO', 'Micron Technology, Inc.'),
    ])
    const service = new SymbolSearchService(bybit, yahoo, [])

    const hits = await searchFirst(service, 'Micron')

    expect(hits[0]).toMatchObject({ symbolId: 'MU', source: 'yahoo' })
    expect(hits[1]).toMatchObject({ symbolId: 'MU.TO', source: 'yahoo' })
  })

  it('keeps ticker searches exactly as they were', async () => {
    const bybit = new FakeCatalogueAdapter('bybit', [
      pair('bybit', 'AAPLUSDT', 'AAPL', 'Perpetual'),
      pair('bybit', 'APEUSDT', 'APE', 'Perpetual'),
    ])
    const bitget = new FakeCatalogueAdapter('bitget', [
      pair('bitget', 'AAPL/USDT:USDT', 'AAPL', 'Perpetual'),
    ])
    const yahoo = new FakeNameAdapter([
      stock('AAPL', 'Apple Inc.'),
      stock('AAPU', 'Direxion Daily AAPL Bull 2X Shares'),
      stock('AAPB', 'GraniteShares 2x Long AAPL Daily ETF'),
    ])
    const service = new SymbolSearchService(bybit, yahoo, [bitget])

    const hits = await searchFirst(service, 'AAPL')

    // The exact symbol tier still leads in merge order (the pinned
    // venue first); the stock itself is in the list, unpromoted, and
    // the non-matching APE pair never leaves its own adapter.
    expect(hits.map((hit) => `${hit.source}|${hit.symbolId}`)).toEqual([
      'bybit|AAPLUSDT',
      'bitget|AAPL/USDT:USDT',
      'yahoo|AAPL',
      'yahoo|AAPU',
      'yahoo|AAPB',
    ])
  })

  it('does not promote a name the query does not lead with (Bitcoin stays as it was)', async () => {
    const bybit = new FakeCatalogueAdapter('bybit', [
      pair('bybit', 'BIOUSDT', 'BIO', 'Perpetual'),
      pair('bybit', 'BTCUSDT', 'BTC', 'Perpetual'),
      pair('bybit', 'BICOUSDT', 'BICO', 'Perpetual'),
      pair('bybit', 'COINUSDT', 'COIN', 'Perpetual'),
    ])
    const gate = new FakeCatalogueAdapter('gate', [
      pair('gate', 'BITCOINFILE/USDT', 'BITCOINFILE', 'Spot'),
    ])
    const yahoo = new FakeNameAdapter([stock('GBTC', 'Grayscale Bitcoin Trust')])
    const service = new SymbolSearchService(bybit, yahoo, [gate])

    const hits = await searchFirst(service, 'Bitcoin')

    expect(hits[0]).toMatchObject({ symbolId: 'BITCOINFILE/USDT', source: 'gate' })
    const gbtcIndex = hits.findIndex((hit) => hit.symbolId === 'GBTC')
    const btcIndex = hits.findIndex((hit) => hit.symbolId === 'BTCUSDT')
    expect(gbtcIndex).toBeGreaterThan(btcIndex)
    expect(gbtcIndex).toBe(hits.length - 1)
  })
})
