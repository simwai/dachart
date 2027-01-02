import { type CcxtAdapter } from './ccxt-adapter.js'
import { type CatalogueLoader } from './catalogue-loader.type.js'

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
