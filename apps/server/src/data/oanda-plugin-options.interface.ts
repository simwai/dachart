import type { OandaCredential } from './oanda-credential.interface.js'
import type { OandaV20Client } from './oanda-v20-client.interface.js'

// What the composition root may hand the OANDA plugin factory. The
// credential provider is the plugin's link to the per-user credential
// store (see OandaAdapterConfig for the contract); without one the
// adapter is built but permanently silent, which is the right shape
// for tests and for any composition that has no credential store.
// The client override exists for the same reason: the default is the
// real HTTP client, tests substitute a fake at the port.
export interface OandaPluginOptions {
  readonly credentialProvider?: (userId: number | undefined) => Promise<OandaCredential | undefined>
  readonly client?: OandaV20Client
}
