import { type PineHostCurrencyRate } from './pine-host-currency-rate.interface.js'
import { type PineHostSecurity } from './pine-host-security.interface.js'

/**
 * Data a host fetched on a script's behalf. The engine can only
 * answer `request.*` calls from what the host supplies; a run
 * without host data computes those calls as `na` (securities) or
 * fails (the request-data family — see pine-host-data.ts).
 */
export interface PineHostData {
  readonly securities?: readonly PineHostSecurity[]
  readonly currencyRates?: readonly PineHostCurrencyRate[]
}
