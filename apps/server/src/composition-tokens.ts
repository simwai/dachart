import type { InjectionToken } from 'tsyringe'

import type { CandleSource } from '@dachart/shared/candle-schemas.js'

import { type Database } from './db/database.type.js'
import type { BybitAdapter } from './data/bybit-adapter.js'
import type { CcxtAdapter } from './data/ccxt-adapter.js'
import type { CcxtExchangeRegistry } from './data/ccxt-exchange-registry.js'
import type { DataSourcePlugin } from './data/data-source-plugin.interface.js'
import type { DataSourceRegistry } from './data/data-source-registry.js'
import type { FundingDataSource } from './data/funding-data-source.interface.js'
import type { MarketDataAdapter } from './data/market-data-adapter.interface.js'
import type { YahooAdapter } from './data/yahoo-adapter.js'
import type { Mailer } from './mail/mailer.interface.js'

// Injection tokens for everything in the composition graph that is not
// a service class: values and infrastructure the composition root
// builds from configuration (database handle, secrets, mailer) and the
// market-data adapters, whose constructors take option objects, arrays
// and resolver closures rather than other services. Service classes
// are their own tokens; these exist so a constructor parameter typed
// as an interface, a scalar or a closure still names exactly one
// registration.
export const DATABASE: InjectionToken<Database> = 'Database'
export const JWT_SECRET: InjectionToken<string> = 'JwtSecret'
export const ADMIN_EMAILS: InjectionToken<readonly string[]> = 'AdminEmails'
export const MAILER: InjectionToken<Mailer> = 'Mailer'
export const BYBIT_ADAPTER: InjectionToken<BybitAdapter> = 'BybitAdapter'
export const YAHOO_ADAPTER: InjectionToken<YahooAdapter> = 'YahooAdapter'
export const CCXT_ADAPTERS: InjectionToken<readonly CcxtAdapter[]> = 'CcxtAdapters'
export const CCXT_REGISTRY: InjectionToken<CcxtExchangeRegistry> = 'CcxtExchangeRegistry'
export const CANDLE_ADAPTER_RESOLVER: InjectionToken<
  (source: CandleSource) => MarketDataAdapter | undefined
> = 'CandleAdapterResolver'
export const STREAMING_ADAPTER_RESOLVER: InjectionToken<
  (source: CandleSource) => CcxtAdapter | undefined
> = 'StreamingAdapterResolver'
export const FUNDING_SOURCES: InjectionToken<
  Readonly<Partial<Record<CandleSource, FundingDataSource>>>
> = 'FundingSources'
export const DATA_SOURCE_PLUGINS: InjectionToken<readonly DataSourcePlugin[]> = 'DataSourcePlugins'
export const DATA_SOURCE_REGISTRY: InjectionToken<DataSourceRegistry> = 'DataSourceRegistry'
export const NOW_MS: InjectionToken<() => number> = 'NowMs'
