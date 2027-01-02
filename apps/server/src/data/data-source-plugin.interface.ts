import type { Result } from 'super-result'

import type { CandleSource } from '@dachart/shared/candle-schemas.js'

import type { DataSourceCredentialField } from './data-source-credential-field.interface.js'
import type { MarketDataAdapter } from './market-data-adapter.interface.js'

// The datasource plugin contract. A plugin is the ONLY thing a new
// market-data source adds: one adapter implementation plus one
// registration in the composition root's plugin list. Consumers
// (candle store, symbol search, the settings surface) read plugins
// from the DataSourceRegistry and never name a source themselves, so
// a new feed is a new file and one registry line, not a new branch in
// every consumer.
//
// `credential` exists because some feeds are bring-your-own-token: a
// source whose data is licensed per account (OANDA) can never be
// served from one shared account to every visitor, so the plugin
// declares the credential it needs and the platform stores each
// user's own, encrypted, and hands it to the adapter factory. A
// plugin without an adapter is registered but silent: it appears in
// the settings surface (so users can connect ahead of time) and
// contributes nothing to search or candles.
export interface DataSourcePlugin {
  readonly source: CandleSource
  readonly displayName: string
  // Which history path the adapter feeds: the generic candle path, or
  // the stock path whose deep-cache rules differ (Yahoo today).
  readonly serves: 'candles' | 'stocks'
  // Merge position in symbol search (lower first) and the per-source
  // hit cap, so one catalogue cannot fill the merged list alone.
  readonly searchOrder: number
  readonly searchLimit: number
  readonly credential?: {
    readonly fields: readonly DataSourceCredentialField[]
  }
  // The credential check the settings surface runs: given the user's
  // stored field values, prove the credential authenticates upstream
  // and answer with a user-readable success line, or an err saying
  // why not. Probing belongs to the plugin because only the plugin
  // knows what "connected" means for its upstream.
  readonly testConnection?: (
    values: Readonly<Record<string, string>>,
  ) => Promise<Result<string, Error>>
  readonly adapter?: MarketDataAdapter
}
