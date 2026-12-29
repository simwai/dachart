// The catalogue of every exchange CCXT can name, minus the venues the
// app wires explicitly. Two shapes per exchange, because they differ
// by orders of magnitude in size:
//
// - a slim search catalogue (symbol ids and labels only, a few hundred
//   KB per exchange at most) for every exchange whose market list
//   loads without API keys — this is what symbol search reads;
// - a full adapter (live CCXT instance with its market list, tens of
//   MB for a large exchange) built on demand when a chart actually
//   opens on that exchange, held in a small LRU so the long tail can
//   never crowd out the service's memory budget.
//
// One exchange failing (geo-block, dead API, keys required) marks only
// that exchange absent; it never blocks or breaks the others.
import ccxt from "ccxt"
import type { Result } from "super-result"

import type { SymbolHit } from "../../shared/api-types.js"
import type { CandleSource } from "../../shared/candle.js"
import {
  CcxtAdapter,
  ccxtProConstructor,
  loadCcxtCatalogue,
  type CcxtCatalogue,
} from "./ccxt-adapter.js"
import { rankSymbolHits } from "./symbol-matching.js"

// Warm-up and search order for the venues users ask for first; every
// other exchange follows in CCXT's own enumeration order.
const PRIORITY_EXCHANGE_IDS: readonly string[] = [
  "kucoin",
  "coinbase",
  "bitstamp",
  "mexc",
  "htx",
  "deribit",
  "bingx",
  "cryptocom",
  "phemex",
  "upbit",
  "gemini",
  "bitvavo",
  "whitebit",
  "lbank",
  "xt",
  "bitrue",
  "poloniex",
  "hitbtc",
  "coinone",
  "bithumb",
]

const WARMUP_CONCURRENCY = 3
const REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000
const REGISTRY_SEARCH_LIMIT = 3
const DEFAULT_MAX_ON_DEMAND_ADAPTERS = 8

export interface ExchangeCatalogueGroup {
  readonly source: CandleSource
  readonly hits: readonly SymbolHit[]
}

export interface ExchangeCatalogueStats {
  readonly knownExchanges: number
  readonly loadedCatalogues: number
  readonly failedCatalogues: number
  readonly pendingCatalogues: number
  readonly catalogueHits: number
  readonly onDemandAdapters: number
}

export type CatalogueLoader = (exchangeId: string) => Promise<Result<CcxtCatalogue, Error>>

export interface CcxtExchangeRegistryConfig {
  readonly httpsProxy: string | undefined
  // Adapters the caller constructed for the venues it wires explicitly
  // (the majors): they serve search, candles, streaming and funding
  // themselves, so the registry neither catalogues nor recreates them.
  readonly pinnedAdapters: readonly CcxtAdapter[]
  // Injectable for tests; production loads through CCXT.
  readonly loadCatalogue?: CatalogueLoader
  readonly maxOnDemandAdapters?: number
}

interface CatalogueEntry {
  readonly exchangeName: string
  readonly hits: readonly SymbolHit[]
}

export class CcxtExchangeRegistry {
  private readonly _httpsProxy: string | undefined
  private readonly _loadCatalogue: CatalogueLoader
  private readonly _maxOnDemandAdapters: number
  private readonly _pinned: ReadonlyMap<string, CcxtAdapter>
  private readonly _exchangeIds: readonly string[]
  private readonly _catalogues = new Map<string, CatalogueEntry>()
  private readonly _failed = new Set<string>()
  private readonly _onDemand = new Map<string, CcxtAdapter>()
  private _warming = false
  private _refreshTimer: NodeJS.Timeout | undefined

  constructor(config: CcxtExchangeRegistryConfig) {
    this._httpsProxy = config.httpsProxy
    this._loadCatalogue =
      config.loadCatalogue ??
      ((exchangeId: string) => loadCcxtCatalogue(exchangeId, this._httpsProxy))
    this._maxOnDemandAdapters = config.maxOnDemandAdapters ?? DEFAULT_MAX_ON_DEMAND_ADAPTERS
    this._pinned = new Map(config.pinnedAdapters.map((adapter) => [adapter.source, adapter]))
    // The native Bybit adapter owns the "bybit" source id, so CCXT's
    // own bybit class is excluded alongside the pinned venues: two
    // sources with one id would collide in every consumer's routing.
    const excluded = new Set<string>([...this._pinned.keys(), "bybit"])
    this._exchangeIds = ccxt.exchanges.filter((exchangeId) => !excluded.has(exchangeId))
  }

  // Every CCXT exchange id this registry is responsible for, in
  // warm-up order (priority venues first, then library order).
  exchangeIds(): readonly string[] {
    const prioritised = PRIORITY_EXCHANGE_IDS.filter((exchangeId) =>
      this._exchangeIds.includes(exchangeId),
    )
    const prioritisedSet = new Set(prioritised)
    return [...prioritised, ...this._exchangeIds.filter((id) => !prioritisedSet.has(id))]
  }

  // Kicks the background warm-up off and returns immediately: startup
  // never waits on a hundred market lists. The refresh pass re-runs
  // the same queue on an interval, which is also how a failed exchange
  // earns its retry.
  startWarmUp(): void {
    if (this._warming) {
      return
    }
    this._warming = true
    void this._warmUpPass().finally(() => {
      this._warming = false
      if (this._refreshTimer === undefined) {
        this._refreshTimer = setInterval(() => {
          this.startWarmUp()
        }, REFRESH_INTERVAL_MS)
        this._refreshTimer.unref()
      }
    })
  }

  // Ranked hits per loaded catalogue, best source first: the preferred
  // source (the pane the user is searching from) leads, then priority
  // venues, then the rest in library order. Exchanges whose catalogue
  // has not loaded yet simply contribute nothing.
  searchGrouped(query: string, preferredSource?: CandleSource): readonly ExchangeCatalogueGroup[] {
    const orderedIds = this.exchangeIds().filter((exchangeId) => this._catalogues.has(exchangeId))
    if (preferredSource !== undefined) {
      const index = orderedIds.indexOf(preferredSource)
      if (index > 0) {
        orderedIds.splice(index, 1)
        orderedIds.unshift(preferredSource)
      }
    }
    const groups: ExchangeCatalogueGroup[] = []
    for (const exchangeId of orderedIds) {
      const entry = this._catalogues.get(exchangeId)
      if (entry === undefined) {
        continue
      }
      const hits = rankSymbolHits(entry.hits, query).slice(0, REGISTRY_SEARCH_LIMIT)
      if (hits.length > 0) {
        groups.push({ source: exchangeId, hits })
      }
    }
    return groups
  }

  // The adapter a candle or funding request for this source must use:
  // a pinned venue's own adapter, or an on-demand one for the long
  // tail. Undefined for ids CCXT does not name (and for the native
  // sources, which are not this registry's to serve).
  adapterFor(source: CandleSource): CcxtAdapter | undefined {
    const pinned = this._pinned.get(source)
    if (pinned !== undefined) {
      return pinned
    }
    if (!this._exchangeIds.includes(source)) {
      return undefined
    }
    const existing = this._onDemand.get(source)
    if (existing !== undefined) {
      // Refresh recency: the map's insertion order is the eviction order.
      this._onDemand.delete(source)
      this._onDemand.set(source, existing)
      return existing
    }
    const adapter = new CcxtAdapter({
      exchangeId: source,
      httpsProxy: this._httpsProxy,
      spotApiUrl: undefined,
    })
    this._onDemand.set(source, adapter)
    while (this._onDemand.size > this._maxOnDemandAdapters) {
      const oldest = this._onDemand.keys().next().value
      if (oldest === undefined) {
        break
      }
      this._onDemand.delete(oldest)
    }
    return adapter
  }

  // Streaming needs a CCXT pro class with watch support; an exchange
  // without one gets no adapter here, so the stream layer can answer
  // with its honest "not available" instead of retrying forever.
  streamingAdapterFor(source: CandleSource): CcxtAdapter | undefined {
    if (ccxtProConstructor(source) === undefined) {
      return undefined
    }
    return this.adapterFor(source)
  }

  stats(): ExchangeCatalogueStats {
    let catalogueHits = 0
    for (const entry of this._catalogues.values()) {
      catalogueHits += entry.hits.length
    }
    return {
      knownExchanges: this._exchangeIds.length,
      loadedCatalogues: this._catalogues.size,
      failedCatalogues: this._failed.size,
      pendingCatalogues: this._exchangeIds.length - this._catalogues.size - this._failed.size,
      catalogueHits,
      onDemandAdapters: this._onDemand.size,
    }
  }

  private async _warmUpPass(): Promise<void> {
    const queue = [...this.exchangeIds()]
    const workers = Array.from({ length: WARMUP_CONCURRENCY }, async () => {
      for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
        await this._loadOne(next)
      }
    })
    await Promise.all(workers)
    const stats = this.stats()
    process.stderr.write(
      `dachart exchange catalogues: ${stats.loadedCatalogues}/${stats.knownExchanges} loaded, ` +
        `${stats.catalogueHits} symbols, ${stats.failedCatalogues} failed\n`,
    )
  }

  private async _loadOne(exchangeId: string): Promise<void> {
    const result = await this._loadCatalogue(exchangeId)
    if (!result.ok) {
      this._failed.add(exchangeId)
      process.stderr.write(
        `dachart exchange catalogue failed for ${exchangeId}: ${result.error.message}\n`,
      )
      return
    }
    this._failed.delete(exchangeId)
    this._catalogues.set(exchangeId, {
      exchangeName: result.value.exchangeName,
      // The exchange's own name rides on every hit: it is the only
      // display name the client can be offered for a long-tail source.
      hits: result.value.hits.map((hit) => ({ ...hit, sourceName: result.value.exchangeName })),
    })
  }
}
