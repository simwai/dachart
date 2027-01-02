// One source failing degrades the result to the other sources' hits;
// only every source failing is an error, so a single exchange outage
// never hides the remaining symbols.
import { inject, injectable } from 'tsyringe'
import {
  BYBIT_ADAPTER,
  CCXT_ADAPTERS,
  CCXT_REGISTRY,
  DATA_SOURCE_PLUGINS,
  YAHOO_ADAPTER,
} from '../composition-tokens.js'
import { err, ok, type Result } from 'super-result'

import { type SymbolHit } from '@dachart/shared/symbol-hit.interface.js'
import type { CandleSource } from '@dachart/shared/candle-schemas.js'

import { logger } from '../logger.js'
import { withTimeout } from './async-helpers.js'
import type { CcxtExchangeRegistry } from './ccxt-exchange-registry.js'
import { DataSourceRegistry } from './data-source-registry.js'
import type { DataSourcePlugin } from './data-source-plugin.interface.js'
import type { MarketDataAdapter } from './market-data-adapter.interface.js'
import { sortSymbolHits } from './symbol-matching.js'
import { bybitPlugin, ccxtPlugin, yahooPlugin } from './wired-data-source-plugins.js'

const MAX_RESULTS = 24
// The CCXT exchange registry's grouped hits slot into the merge at
// this order: after the pinned venues, before Yahoo's name matches.
const REGISTRY_GROUP_ORDER = 30
// A source that has not answered within this budget is left out of
// the merge instead of stalling the search. Its catalogue load keeps
// running inside the adapter and is cached there, so the next search
// sees it warm; without the budget, one cold or failing exchange held
// every search for its full retry chain (~90s) and the UI sat on
// "Searching..." with no bound at all.
const SOURCE_TIMEOUT_MS = 4_000
const WARMUP_QUERY = 'BTC'

@injectable()
export class SymbolSearchService {
  private readonly _sources: DataSourceRegistry
  private readonly _registry: CcxtExchangeRegistry | undefined

  constructor(
    @inject(BYBIT_ADAPTER) bybit: MarketDataAdapter,
    @inject(YAHOO_ADAPTER) yahoo: MarketDataAdapter,
    @inject(CCXT_ADAPTERS) ccxtAdapters: readonly MarketDataAdapter[] = [],
    @inject(CCXT_REGISTRY) registry?: CcxtExchangeRegistry,
    // The datasource plugin list is the registry this service routes
    // through: the wired adapters above are registered into it as
    // their plugins, and any further plugin with an adapter joins
    // the search without a wiring change here.
    @inject(DATA_SOURCE_PLUGINS) plugins: readonly DataSourcePlugin[] = [],
  ) {
    const sources = new DataSourceRegistry()
    sources.register(bybitPlugin(bybit))
    for (const adapter of ccxtAdapters) {
      sources.register(ccxtPlugin(adapter))
    }
    sources.register(yahooPlugin(yahoo))
    for (const plugin of plugins) {
      sources.register(plugin)
    }
    this._sources = sources
    this._registry = registry
  }

  // Loads every local catalogue once, off the request path: the first
  // user search after a restart must not pay the cold loadMarkets of
  // nine sources. Yahoo answers each query from its own remote index,
  // so it has no local catalogue to warm. The registry's hundred-plus
  // catalogues warm in the background instead: awaiting them here
  // would hold startup hostage to the slowest exchange on the list.
  async warmUp(): Promise<void> {
    this._registry?.startWarmUp()
    const localSources = this._sources
      .searchablePlugins()
      .filter((plugin) => plugin.serves === 'candles')
    await Promise.all(
      localSources.map(async (plugin) => {
        const adapter = plugin.adapter as MarketDataAdapter
        const result = await adapter.searchSymbols(WARMUP_QUERY, 1)
        if (!result.ok) {
          logger.error(
            `dachart symbol catalogue warm-up failed for ${adapter.source}: ${result.error.message}`,
          )
        }
      }),
    )
    logger.info('dachart symbol catalogues warmed')
  }

  async search(
    query: string,
    preferredSource?: CandleSource,
    userId?: number,
  ): Promise<Result<readonly SymbolHit[], Error>> {
    const plugins = this._sources.searchablePlugins()
    const searched = await Promise.all(
      plugins.map(async (plugin) => ({
        plugin,
        result: await this._searchSource(
          plugin.adapter as MarketDataAdapter,
          query,
          plugin.searchLimit,
          userId,
        ),
      })),
    )
    const registryGroups = this._registry?.searchGrouped(query, preferredSource) ?? []
    if (searched.every((entry) => !entry.result.ok) && registryGroups.length === 0) {
      return err(new Error('no symbol source answered'))
    }
    // Merge order is the source priority within a match tier (the
    // merged sort is tier-only and stable): the caller's own source
    // first when one is named, then each plugin's declared order --
    // the default source, the pinned venues, the registry's priority
    // order, and Yahoo's name matches last.
    const contributions: Array<{
      order: number
      source: CandleSource
      hits: readonly SymbolHit[]
    }> = []
    for (const entry of searched) {
      if (entry.result.ok) {
        contributions.push({
          order: entry.plugin.searchOrder,
          source: entry.plugin.source,
          hits: entry.result.value,
        })
      }
    }
    for (const group of registryGroups) {
      contributions.push({ order: REGISTRY_GROUP_ORDER, source: group.source, hits: group.hits })
    }
    contributions.sort((a, b) => a.order - b.order)
    const ordered = contributions.map((entry) => ({ source: entry.source, hits: entry.hits }))
    if (preferredSource !== undefined) {
      const index = ordered.findIndex((entry) => entry.source === preferredSource)
      if (index > 0) {
        const [preferred] = ordered.splice(index, 1)
        if (preferred !== undefined) {
          ordered.unshift(preferred)
        }
      }
    }
    const seen = new Set<string>()
    const merged: SymbolHit[] = []
    for (const contribution of ordered) {
      for (const hit of contribution.hits) {
        const key = `${hit.source}|${hit.symbolId}`
        if (!seen.has(key)) {
          seen.add(key)
          merged.push(hit)
        }
      }
    }
    return ok(sortSymbolHits(merged, query).slice(0, MAX_RESULTS))
  }

  private async _searchSource(
    adapter: MarketDataAdapter,
    query: string,
    limit: number,
    userId?: number,
  ): Promise<Result<readonly SymbolHit[], Error>> {
    const attempted = await withTimeout(
      adapter.searchSymbols(query, limit, userId),
      SOURCE_TIMEOUT_MS,
      adapter.source,
    )
    const result = attempted.ok ? attempted.value : attempted
    if (!result.ok) {
      // A silent source must be visible in the log: from the user's
      // side a degraded result and a complete one look alike.
      logger.warn(
        `dachart symbol search: source ${adapter.source} unavailable: ${result.error.message}`,
      )
    }
    return result
  }
}
