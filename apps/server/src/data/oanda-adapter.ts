import { err, ok, type Result } from 'super-result'

import type { Candle } from '@dachart/shared/candle.interface.js'
import type { SymbolHit } from '@dachart/shared/symbol-hit.interface.js'

import type { MarketDataAdapter } from './market-data-adapter.interface.js'
import type { OandaAdapterConfig } from './oanda-adapter-config.interface.js'
import type { OandaCredential } from './oanda-credential.interface.js'
import { oandaGranularityForTimeframe, oandaWindowEndMs } from './oanda-granularity.js'
import {
  OANDA_INSTRUMENTS,
  oandaInstrument,
  oandaLabel,
  oandaSymbolId,
} from './oanda-instruments.js'
import type { OandaRawCandle } from './oanda-raw-candle.interface.js'
import { rankSymbolHits } from './symbol-matching.js'

const DEFAULT_LIMIT = 500

// The OANDA adapter: a bring-your-own-token source, so every method
// starts at the credential. A user without a connected token gets
// silence -- no search hits, an error on candles -- never another
// user's data and never an empty series pretending the market is
// closed. The token also gates the account resolution: the first
// candle read for a credential lists its accounts once (the candles
// endpoint itself is not account-scoped, but the resolution proves
// the token authenticates and names the account the data is licensed
// to), and the answer is cached per credential for the adapter's
// lifetime. Multi-account tokens resolve to the first account, which
// is the primary one in OANDA's own ordering.
export class OandaAdapter implements MarketDataAdapter {
  readonly source = 'oanda' as const
  private readonly _config: OandaAdapterConfig
  private readonly _accountByCredential = new Map<string, Promise<Result<string, Error>>>()

  constructor(config: OandaAdapterConfig) {
    this._config = config
  }

  async searchSymbols(
    query: string,
    limit: number,
    userId?: number,
  ): Promise<Result<readonly SymbolHit[], Error>> {
    const credential = await this._config.credentialProvider(userId)
    if (credential === undefined) {
      return ok([])
    }
    const hits: SymbolHit[] = OANDA_INSTRUMENTS.map((instrument) => {
      const symbolId = oandaSymbolId(instrument)
      return { symbolId, source: this.source, label: oandaLabel(symbolId) }
    })
    return ok(rankSymbolHits(hits, query).slice(0, limit))
  }

  async fetchCandles(
    symbolId: string,
    timeframe: string,
    limit: number = DEFAULT_LIMIT,
    userId?: number,
  ): Promise<Result<readonly Candle[], Error>> {
    const prepared = await this._prepare(symbolId, timeframe, userId)
    if (!prepared.ok) {
      return prepared
    }
    const { credential, granularity } = prepared.value
    const fetched = await this._config.client.fetchCandles(credential, {
      instrument: oandaInstrument(symbolId),
      granularity,
      count: limit,
    })
    if (!fetched.ok) {
      return fetched
    }
    return ok(this._closedCandles(fetched.value, symbolId, timeframe).slice(-limit))
  }

  async fetchCandlesBefore(
    symbolId: string,
    timeframe: string,
    endMs: number,
    limit: number,
    userId?: number,
  ): Promise<Result<readonly Candle[], Error>> {
    const prepared = await this._prepare(symbolId, timeframe, userId)
    if (!prepared.ok) {
      return prepared
    }
    const { credential, granularity } = prepared.value
    // v20 range reads are windowed by from/to, and the window the
    // endpoint can span at one granularity is bounded; asking for the
    // bars ending at endMs means a window of limit bars back from it.
    const stepMs = oandaWindowEndMs(0, timeframe)
    const fetched = await this._config.client.fetchCandles(credential, {
      instrument: oandaInstrument(symbolId),
      granularity,
      fromMs: endMs - stepMs * (limit + 1),
      toMs: endMs,
    })
    if (!fetched.ok) {
      return fetched
    }
    const page = this._closedCandles(fetched.value, symbolId, timeframe).filter(
      (candle) => oandaWindowEndMs(candle.timeMs, timeframe) <= endMs,
    )
    return ok(page.slice(-limit))
  }

  // The shared gate for both candle paths: a known instrument, a
  // served timeframe, a connected credential, and the one-time
  // account resolution for that credential. Every failure is an err
  // with the reason -- an adapter that answered an empty series here
  // would read as "no data" for what is really "not connected".
  private async _prepare(
    symbolId: string,
    timeframe: string,
    userId: number | undefined,
  ): Promise<Result<{ credential: OandaCredential; granularity: string }, Error>> {
    const instrument = oandaInstrument(symbolId)
    if (!OANDA_INSTRUMENTS.includes(instrument)) {
      return err(new Error(`OANDA serves no instrument ${symbolId}.`))
    }
    const granularity = oandaGranularityForTimeframe(timeframe)
    if (granularity === undefined) {
      return err(
        new Error(
          `OANDA serves no ${timeframe} candles (it serves the ladder steps with a native v20 granularity).`,
        ),
      )
    }
    const credential = await this._config.credentialProvider(userId)
    if (credential === undefined) {
      return err(
        new Error('OANDA is not connected. Connect your OANDA token under Data sources first.'),
      )
    }
    const account = await this._resolveAccount(credential)
    if (!account.ok) {
      return account
    }
    return ok({ credential, granularity })
  }

  private async _resolveAccount(credential: OandaCredential): Promise<Result<string, Error>> {
    const key = `${credential.environment}:${credential.token}`
    const cached = this._accountByCredential.get(key)
    if (cached !== undefined) {
      return cached
    }
    const resolution = (async (): Promise<Result<string, Error>> => {
      const accounts = await this._config.client.listAccounts(credential)
      if (!accounts.ok) {
        return accounts
      }
      const first = accounts.value[0]
      if (first === undefined) {
        return err(new Error('OANDA accepted the token but returned no account.'))
      }
      return ok(first)
    })()
    this._accountByCredential.set(key, resolution)
    return resolution
  }

  // The closed-candle rule, enforced here and nowhere else: a bar is
  // served only when OANDA flags it complete AND its window has ended
  // by now. The flag alone is upstream's claim; the window check is
  // ours, so a mis-flagged or clock-skewed forming bar still never
  // reaches a chart, a test or an alert.
  private _closedCandles(
    raw: readonly OandaRawCandle[],
    symbolId: string,
    timeframe: string,
  ): Candle[] {
    const now = this._config.nowMs?.() ?? Date.now()
    return raw
      .filter((candle) => candle.complete && oandaWindowEndMs(candle.timeMs, timeframe) <= now)
      .map((candle) => ({
        timeMs: candle.timeMs,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
        volume: candle.volume,
        symbolId,
        timeframe,
        source: this.source,
      }))
      .sort((a, b) => a.timeMs - b.timeMs)
  }
}
