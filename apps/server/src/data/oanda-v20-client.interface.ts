import type { Result } from 'super-result'

import type { OandaCandleRequest } from './oanda-candle-request.interface.js'
import type { OandaCredential } from './oanda-credential.interface.js'
import type { OandaRawCandle } from './oanda-raw-candle.interface.js'

// The port the OANDA adapter talks to: the whole v20 surface this
// platform needs, and nothing more. Simon's ruling of 2026-12-31
// (option B) stands behind the split: no maintained, typed v20 client
// library exists (the official @oanda/v20 ships no types and is
// unmaintained since ~2021; the typed community forks are abandoned),
// so the wire knowledge is hand-rolled but confined to the single
// implementation of this port (oanda-http-client.ts). If a maintained
// client ever appears, it replaces that one file; the adapter, the
// plugin and the tests sit behind this interface and do not change.
export interface OandaV20Client {
  // The account ids the credential can see, in upstream order. The
  // first is the account the adapter resolves to; the call doubles as
  // the credential check, because a rejected token fails here before
  // any candle path depends on it.
  listAccounts(credential: OandaCredential): Promise<Result<readonly string[], Error>>
  // Candles for one instrument at one granularity, ascending by bar
  // start, forming candle included and flagged -- filtering it out is
  // the adapter's closed-candle duty, not the wire's.
  fetchCandles(
    credential: OandaCredential,
    request: OandaCandleRequest,
  ): Promise<Result<readonly OandaRawCandle[], Error>>
}
