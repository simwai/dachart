import { err, ok, type Result } from 'super-result'
import { describe, expect, it, vi } from 'vitest'

import { type SymbolHit } from '../packages/shared/src/symbol-hit.interface.js'
import { CcxtAdapter } from '../apps/server/src/data/ccxt-adapter.js'
import { type CcxtCatalogue } from '../apps/server/src/data/ccxt-catalogue.interface.js'
import { CcxtExchangeRegistry } from '../apps/server/src/data/ccxt-exchange-registry.js'

function hit(source: string, symbolId: string): SymbolHit {
  return { symbolId, source, label: symbolId }
}

// The fake loader stands in for CCXT market loads: a few exchanges
// answer with a small catalogue, everything else fails the way a
// geo-blocked or key-gated exchange fails in production.
function fakeLoader(known: Readonly<Record<string, readonly SymbolHit[]>>) {
  return async (exchangeId: string): Promise<Result<CcxtCatalogue, Error>> => {
    const hits = known[exchangeId]
    if (hits === undefined) {
      return err(new Error(`${exchangeId} is unreachable`))
    }
    return ok({ exchangeName: `${exchangeId}Name`, hits })
  }
}

function registryWith(
  known: Readonly<Record<string, readonly SymbolHit[]>>,
  maxOnDemandAdapters?: number,
): CcxtExchangeRegistry {
  const pinned = new CcxtAdapter({
    exchangeId: 'okx',
    httpsProxy: undefined,
    spotApiUrl: undefined,
  })
  return new CcxtExchangeRegistry({
    httpsProxy: undefined,
    pinnedAdapters: [pinned],
    loadCatalogue: fakeLoader(known),
    ...(maxOnDemandAdapters === undefined ? {} : { maxOnDemandAdapters }),
  })
}

async function warmed(
  known: Readonly<Record<string, readonly SymbolHit[]>>,
): Promise<CcxtExchangeRegistry> {
  const registry = registryWith(known)
  registry.startWarmUp()
  await vi.waitFor(() => {
    const stats = registry.stats()
    expect(stats.pendingCatalogues).toBe(0)
  })
  return registry
}

describe('CcxtExchangeRegistry enumeration', () => {
  it('covers the CCXT long tail but not the pinned venues or native bybit', () => {
    const registry = registryWith({})
    const ids = registry.exchangeIds()
    expect(ids).toContain('kucoin')
    expect(ids).toContain('coinbase')
    expect(ids).not.toContain('okx')
    expect(ids).not.toContain('bybit')
    expect(ids.length).toBeGreaterThan(80)
  })

  it('warms priority venues before the library-order tail', () => {
    const registry = registryWith({})
    const ids = registry.exchangeIds()
    expect(ids.indexOf('kucoin')).toBeLessThan(ids.indexOf('zaif'))
    expect(ids.indexOf('coinbase')).toBeLessThan(ids.indexOf('zaif'))
  })
})

describe('CcxtExchangeRegistry catalogues', () => {
  it('searches loaded catalogues in priority order and stamps the exchange name', async () => {
    const registry = await warmed({
      zaif: [hit('zaif', 'XRP/JPY')],
      kucoin: [hit('kucoin', 'BTC/USDT')],
      coinbase: [hit('coinbase', 'BTC/USD')],
    })
    const groups = registry.searchGrouped('btc')
    expect(groups.map((group) => group.source)).toEqual(['kucoin', 'coinbase'])
    expect(groups[0]?.hits[0]?.sourceName).toBe('kucoinName')
  })

  it('keeps a failing exchange from breaking the others', async () => {
    const registry = await warmed({ kucoin: [hit('kucoin', 'BTC/USDT')] })
    const stats = registry.stats()
    expect(stats.loadedCatalogues).toBe(1)
    expect(stats.failedCatalogues).toBeGreaterThan(80)
    expect(registry.searchGrouped('btc')).toHaveLength(1)
  })

  it('leads with the preferred source when it has a catalogue', async () => {
    const registry = await warmed({
      kucoin: [hit('kucoin', 'BTC/USDT')],
      coinbase: [hit('coinbase', 'BTC/USD')],
    })
    const groups = registry.searchGrouped('btc', 'coinbase')
    expect(groups[0]?.source).toBe('coinbase')
  })
})

describe('CcxtExchangeRegistry adapters', () => {
  it('serves pinned adapters as-is and refuses ids it does not own', () => {
    const registry = registryWith({})
    const pinned = registry.adapterFor('okx')
    expect(pinned).toBeInstanceOf(CcxtAdapter)
    expect(registry.adapterFor('okx')).toBe(pinned)
    expect(registry.adapterFor('bybit')).toBeUndefined()
    expect(registry.adapterFor('yahoo')).toBeUndefined()
    expect(registry.adapterFor('not-an-exchange')).toBeUndefined()
  })

  it('bounds the on-demand adapters with an LRU', () => {
    const registry = registryWith({}, 2)
    const first = registry.adapterFor('kucoin')
    registry.adapterFor('coinbase')
    registry.adapterFor('bitstamp')
    expect(registry.stats().onDemandAdapters).toBe(2)
    // KuCoin was the least recently used, so it was evicted and a
    // fresh adapter is built on the next ask.
    expect(registry.adapterFor('kucoin')).not.toBe(first)
  })

  it('offers streaming only where CCXT pro has the exchange', () => {
    const registry = registryWith({})
    expect(registry.streamingAdapterFor('kucoin')).toBeInstanceOf(CcxtAdapter)
    expect(registry.streamingAdapterFor('zaif')).toBeUndefined()
  })
})
