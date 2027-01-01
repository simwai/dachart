import type { DatabentoHistoricalClient } from './databento-historical-client.interface.js'

export interface DatabentoAdapterConfig {
  readonly client: DatabentoHistoricalClient
  // The bring-your-own-key lookup: resolves the connected user's own
  // Databento API key at call time, or undefined when no key is
  // connected. The adapter never holds a key itself -- keys belong to
  // users, are stored encrypted by the datasource credential layer,
  // and a source with no key must stay silent rather than fall back
  // to anyone else's account (Databento data is billed per record and
  // CME-licensed per account, so serving one account's feed to every
  // visitor is not a configuration we offer).
  readonly apiKeyProvider: () => Promise<string | undefined>
  readonly nowMs: () => number
}
