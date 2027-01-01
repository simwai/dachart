import { err, from, ok, type Result } from 'super-result'
import { z } from 'zod'

import type { OandaCandleRequest } from './oanda-candle-request.interface.js'
import type { OandaCredential } from './oanda-credential.interface.js'
import type { OandaRawCandle } from './oanda-raw-candle.interface.js'
import type { OandaV20Client } from './oanda-v20-client.interface.js'

// The one file that knows OANDA's wire format: the v20 hosts, the
// bearer auth, the query parameters and the response shapes. It is
// deliberately thin and sits behind the OandaV20Client port (see that
// file for the library survey behind Simon's option-B ruling), so a
// future maintained client replaces this file alone.
//
// Wire facts, from OANDA's v20 documentation:
// - Hosts are per environment: api-fxpractice.oanda.com for practice
//   tokens, api-fxtrade.oanda.com for live ones; a token presented to
//   the wrong host is rejected exactly like a revoked one.
// - GET /v3/accounts lists the accounts a token can see.
// - GET /v3/instruments/{instrument}/candles is NOT account-scoped:
//   market data hangs off the instrument, so no account id belongs in
//   the candle path. `price=M` asks for mid candles; prices arrive as
//   decimal strings; `time` is RFC 3339; the currently forming candle
//   is included and flagged complete=false.
// - Calendar granularities (D, W, M) default to a 17:00 New York
//   alignment. The platform anchors every other source's bars at UTC,
//   so the client pins dailyAlignment=0, alignmentTimezone=UTC and
//   weeklyAlignment=Monday for those granularities instead of letting
//   OANDA bars sit five hours off every other feed's.

const accountsResponseSchema = z.object({
  accounts: z.array(z.object({ id: z.string() })),
})

const priceSchema = z.object({
  o: z.string(),
  h: z.string(),
  l: z.string(),
  c: z.string(),
})

const candlesResponseSchema = z.object({
  candles: z.array(
    z.object({
      complete: z.boolean(),
      volume: z.number(),
      time: z.string(),
      mid: priceSchema,
    }),
  ),
})

const errorBodySchema = z.object({ errorMessage: z.string() })

const CALENDAR_GRANULARITIES: ReadonlySet<string> = new Set(['D', 'W', 'M'])

const MAX_RETRY_DELAY_MS = 5_000

const DEFAULT_RETRY_DELAY_MS = 1_000

export function oandaHost(environment: string): string {
  return environment === 'live' ? 'api-fxtrade.oanda.com' : 'api-fxpractice.oanda.com'
}

export class OandaHttpClient implements OandaV20Client {
  async listAccounts(credential: OandaCredential): Promise<Result<readonly string[], Error>> {
    const response = await this._get(credential, '/v3/accounts')
    if (!response.ok) {
      return response
    }
    const payload = await this._json(response.value)
    if (!payload.ok) {
      return payload
    }
    const parsed = accountsResponseSchema.safeParse(payload.value)
    if (!parsed.success) {
      return err(new Error('OANDA answered with an unexpected response shape.'))
    }
    return ok(parsed.data.accounts.map((account) => account.id))
  }

  async fetchCandles(
    credential: OandaCredential,
    request: OandaCandleRequest,
  ): Promise<Result<readonly OandaRawCandle[], Error>> {
    const params = new URLSearchParams({ price: 'M', granularity: request.granularity })
    if (request.fromMs !== undefined && request.toMs !== undefined) {
      params.set('from', new Date(request.fromMs).toISOString())
      params.set('to', new Date(request.toMs).toISOString())
    } else if (request.count !== undefined) {
      params.set('count', String(request.count))
    }
    if (CALENDAR_GRANULARITIES.has(request.granularity)) {
      params.set('dailyAlignment', '0')
      params.set('alignmentTimezone', 'UTC')
      params.set('weeklyAlignment', 'Monday')
    }
    const path = `/v3/instruments/${encodeURIComponent(request.instrument)}/candles?${params.toString()}`
    const response = await this._get(credential, path)
    if (!response.ok) {
      return response
    }
    const payload = await this._json(response.value)
    if (!payload.ok) {
      return payload
    }
    const parsed = candlesResponseSchema.safeParse(payload.value)
    if (!parsed.success) {
      return err(new Error('OANDA answered with an unexpected response shape.'))
    }
    const candles: OandaRawCandle[] = []
    for (const candle of parsed.data.candles) {
      const timeMs = Date.parse(candle.time)
      const open = Number(candle.mid.o)
      const high = Number(candle.mid.h)
      const low = Number(candle.mid.l)
      const close = Number(candle.mid.c)
      if (![timeMs, open, high, low, close].every(Number.isFinite)) {
        return err(new Error('OANDA answered with an unreadable candle.'))
      }
      candles.push({
        timeMs,
        complete: candle.complete,
        open,
        high,
        low,
        close,
        volume: candle.volume,
      })
    }
    return ok(candles)
  }

  // One authenticated GET with the error honesty the adapter promises:
  // a rejected token says so (and names the environment, the usual
  // cause), a rate limit backs off once on OANDA's own Retry-After
  // hint and then surfaces instead of looping, and an upstream error
  // body is quoted rather than swallowed into an empty result.
  private async _get(
    credential: OandaCredential,
    path: string,
    isRetry = false,
  ): Promise<Result<Response, Error>> {
    const response = await from(() =>
      fetch(`https://${oandaHost(credential.environment)}${path}`, {
        headers: { Authorization: `Bearer ${credential.token}` },
      }),
    )
    if (!response.ok) {
      return err(new Error('OANDA could not be reached. Check the connection and try again.'))
    }
    const answer = response.value
    if (answer.status === 401 || answer.status === 403) {
      return err(
        new Error(
          `OANDA rejected the token for the ${credential.environment} environment. Check the token and that it was created for ${credential.environment}, not the other environment.`,
        ),
      )
    }
    if (answer.status === 429) {
      if (isRetry) {
        return err(new Error('OANDA rate limit reached. Wait a moment and try again.'))
      }
      await this._sleep(this._retryDelayMs(answer))
      return this._get(credential, path, true)
    }
    if (!answer.ok) {
      const payload = await this._json(answer)
      const parsed = payload.ok ? errorBodySchema.safeParse(payload.value) : undefined
      const detail = parsed?.success ? `: ${parsed.data.errorMessage}` : ''
      return err(new Error(`OANDA answered with status ${answer.status}${detail}.`))
    }
    return ok(answer)
  }

  private async _json(response: Response): Promise<Result<unknown, Error>> {
    const payload = await from(() => response.json())
    if (!payload.ok) {
      return err(new Error('OANDA answered with an unreadable response.'))
    }
    return ok(payload.value)
  }

  private _retryDelayMs(response: Response): number {
    const header = response.headers.get('Retry-After')
    const seconds = header === null ? Number.NaN : Number(header)
    if (!Number.isFinite(seconds) || seconds < 0) {
      return DEFAULT_RETRY_DELAY_MS
    }
    return Math.min(seconds * 1_000, MAX_RETRY_DELAY_MS)
  }

  private async _sleep(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms))
  }
}
