import type { OandaCredential } from './oanda-credential.interface.js'
import type { OandaV20Client } from './oanda-v20-client.interface.js'

// What the composition root hands the OANDA adapter: the v20 port and
// the per-user credential lookup. The provider is the adapter's only
// window into the credential store -- it receives the requesting
// user's id (undefined for guests) and answers with that user's
// decrypted credential or undefined. Undefined is the silence signal:
// a user without a connected token gets no OANDA search hits and no
// OANDA candles, because the data is licensed to their account, not
// to the platform. `nowMs` exists for the closed-candle tests; in
// production it is the wall clock.
export interface OandaAdapterConfig {
  readonly client: OandaV20Client
  readonly credentialProvider: (userId: number | undefined) => Promise<OandaCredential | undefined>
  readonly nowMs?: () => number
}
