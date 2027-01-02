import type { DataSourcePlugin } from './data-source-plugin.interface.js'
import type { MarketDataAdapter } from './market-data-adapter.interface.js'

// Descriptors for the sources that were wired before the plugin API
// existed. They live in one place because three consumers build a
// registry from the same adapters -- the composition root for the
// canonical list, and the candle store / search service for their
// direct-construction fallback -- and the search metadata (order and
// per-source cap) must not drift between them. The caps keep any one
// catalogue from filling the merged result alone: the native perp
// catalogue and each CCXT catalogue hold thousands of near-identical
// pairs for a broad query.
export function bybitPlugin(adapter: MarketDataAdapter): DataSourcePlugin {
  return {
    source: 'bybit',
    displayName: 'Bybit',
    serves: 'candles',
    searchOrder: 10,
    searchLimit: 8,
    adapter,
  }
}

export function ccxtPlugin(adapter: MarketDataAdapter): DataSourcePlugin {
  return {
    source: adapter.source,
    displayName: adapter.source,
    serves: 'candles',
    searchOrder: 20,
    searchLimit: 3,
    adapter,
  }
}

export function yahooPlugin(adapter: MarketDataAdapter): DataSourcePlugin {
  return {
    source: 'yahoo',
    displayName: 'Yahoo',
    serves: 'stocks',
    searchOrder: 40,
    searchLimit: 6,
    adapter,
  }
}
