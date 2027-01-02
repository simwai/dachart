import { err, ok, type Result } from 'super-result'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { OandaAdapter } from '../apps/server/src/data/oanda-adapter.js'
import type { OandaCandleRequest } from '../apps/server/src/data/oanda-candle-request.interface.js'
import type { OandaCredential } from '../apps/server/src/data/oanda-credential.interface.js'
import { OandaHttpClient } from '../apps/server/src/data/oanda-http-client.js'
import type { OandaRawCandle } from '../apps/server/src/data/oanda-raw-candle.interface.js'
import type { OandaV20Client } from '../apps/server/src/data/oanda-v20-client.interface.js'

// 2026-12-31 12:00 UTC: the fixed "now" every closed-candle decision
// in this file is made against.
const NOW = Date.UTC(2026, 11, 31, 12, 0, 0)
const HOUR = 3_600_000

const CREDENTIAL: OandaCredential = { token: 'token-1234', environment: 'practice' }

class FakeClient implements OandaV20Client {
  accountsResult: Result<readonly string[], Error> = ok(['101-001-1-001', '101-001-1-002'])
  candlesResult: Result<readonly OandaRawCandle[], Error> = ok([])
  accountCalls = 0
  readonly candleRequests: OandaCandleRequest[] = []

  async listAccounts(): Promise<Result<readonly string[], Error>> {
    this.accountCalls += 1
    return this.accountsResult
  }

  async fetchCandles(
    _credential: OandaCredential,
    request: OandaCandleRequest,
  ): Promise<Result<readonly OandaRawCandle[], Error>> {
    this.candleRequests.push(request)
    return this.candlesResult
  }
}

function rawCandle(timeMs: number, complete: boolean, close = 1.1): OandaRawCandle {
  return { timeMs, complete, open: close, high: close, low: close, close, volume: 7 }
}

function adapterWith(client: FakeClient, connected = true): OandaAdapter {
  return new OandaAdapter({
    client,
    credentialProvider: async () => (connected ? CREDENTIAL : undefined),
    nowMs: () => NOW,
  })
}

describe('OandaAdapter search', () => {
  it('is silent for a user without a connected credential', async () => {
    const client = new FakeClient()
    const adapter = adapterWith(client, false)
    const hits = await adapter.searchSymbols('XAU', 6, 42)
    expect(hits.ok && hits.value).toEqual([])
    const guest = await adapter.searchSymbols('XAU', 6, undefined)
    expect(guest.ok && guest.value).toEqual([])
  })

  it('returns the curated catalogue for a connected user, metals first hit XAU/USD', async () => {
    const adapter = adapterWith(new FakeClient())
    const gold = await adapter.searchSymbols('XAU', 6, 42)
    expect(gold.ok).toBe(true)
    if (gold.ok) {
      expect(gold.value[0]?.symbolId).toBe('XAU/USD')
      expect(gold.value[0]?.source).toBe('oanda')
      // The shared fuzzy tier may surface XAG/USD for 'XAU', but the
      // gold hit leads: XAU_USD sits before XAG_USD in the catalogue
      // and outranks it here.
      const ids = gold.value.map((hit) => hit.symbolId)
      expect(ids.indexOf('XAU/USD')).toBeLessThan(ids.indexOf('XAG/USD'))
    }
    const euro = await adapter.searchSymbols('EUR/USD', 6, 42)
    expect(euro.ok && euro.value[0]?.symbolId).toBe('EUR/USD')
  })
})

describe('OandaAdapter candles', () => {
  it('maps mid candles and drops the forming bar by flag and by window', async () => {
    const client = new FakeClient()
    client.candlesResult = ok([
      rawCandle(NOW - 3 * HOUR, true, 1.09),
      rawCandle(NOW - 2 * HOUR, false, 1.1),
      rawCandle(NOW - HOUR, true, 1.11),
      // Flagged complete but its window has not ended: the house rule
      // trusts the window, not the flag.
      rawCandle(NOW, true, 1.12),
    ])
    const adapter = adapterWith(client)
    const result = await adapter.fetchCandles('EUR/USD', '1h', 10, 42)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((candle) => candle.timeMs)).toEqual([NOW - 3 * HOUR, NOW - HOUR])
      const first = result.value[0]
      expect(first?.close).toBe(1.09)
      expect(first?.symbolId).toBe('EUR/USD')
      expect(first?.timeframe).toBe('1h')
      expect(first?.source).toBe('oanda')
      expect(first?.volume).toBe(7)
    }
    expect(client.candleRequests[0]?.granularity).toBe('H1')
    expect(client.candleRequests[0]?.instrument).toBe('EUR_USD')
    expect(client.candleRequests[0]?.count).toBe(10)
  })

  it('maps the ladder to native granularities and refuses the steps v20 lacks', async () => {
    const client = new FakeClient()
    const adapter = adapterWith(client)
    await adapter.fetchCandles('XAU/USD', '4h', 5, 42)
    expect(client.candleRequests.at(-1)?.granularity).toBe('H4')
    await adapter.fetchCandles('XAU/USD', '1d', 5, 42)
    expect(client.candleRequests.at(-1)?.granularity).toBe('D')
    await adapter.fetchCandles('XAU/USD', '1M', 5, 42)
    expect(client.candleRequests.at(-1)?.granularity).toBe('M')
    const refused = await adapter.fetchCandles('XAU/USD', '3m', 5, 42)
    expect(refused.ok).toBe(false)
    if (!refused.ok) {
      expect(refused.error.message).toContain('serves no 3m candles')
    }
    expect(client.candleRequests).toHaveLength(3)
  })

  it('refuses unknown instruments and unconnected users instead of returning empty series', async () => {
    const adapter = adapterWith(new FakeClient())
    const unknown = await adapter.fetchCandles('BTC/USD', '1h', 5, 42)
    expect(unknown.ok).toBe(false)
    const silent = adapterWith(new FakeClient(), false)
    const refused = await silent.fetchCandles('EUR/USD', '1h', 5, 42)
    expect(refused.ok).toBe(false)
    if (!refused.ok) {
      expect(refused.error.message).toContain('not connected')
    }
  })

  it('resolves the account once per credential and propagates a token rejection', async () => {
    const client = new FakeClient()
    const adapter = adapterWith(client)
    await adapter.fetchCandles('EUR/USD', '1h', 5, 42)
    await adapter.fetchCandles('EUR/USD', '1h', 5, 42)
    expect(client.accountCalls).toBe(1)

    const rejecting = new FakeClient()
    rejecting.accountsResult = err(
      new Error('OANDA rejected the token for the practice environment.'),
    )
    const refused = await adapterWith(rejecting).fetchCandles('EUR/USD', '1h', 5, 42)
    expect(refused.ok).toBe(false)
    if (!refused.ok) {
      expect(refused.error.message).toContain('rejected the token')
    }
    expect(rejecting.candleRequests).toHaveLength(0)
  })

  it('pages backwards with a to-window and keeps only bars ended by endMs', async () => {
    const client = new FakeClient()
    client.candlesResult = ok([
      rawCandle(NOW - 5 * HOUR, true),
      rawCandle(NOW - 4 * HOUR, true),
      rawCandle(NOW - 3 * HOUR, true),
      rawCandle(NOW - 2 * HOUR, true),
    ])
    const adapter = adapterWith(client)
    const endMs = NOW - 2 * HOUR
    const result = await adapter.fetchCandlesBefore('EUR/USD', '1h', endMs, 2, 42)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((candle) => candle.timeMs)).toEqual([NOW - 4 * HOUR, NOW - 3 * HOUR])
    }
    const request = client.candleRequests[0]
    expect(request?.toMs).toBe(endMs)
    expect(request?.fromMs).toBeLessThan(endMs)
    expect(request?.count).toBeUndefined()
  })
})

describe('OandaHttpClient wire behaviour', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function stubFetch(handler: (url: string, init?: RequestInit) => unknown): void {
    vi.stubGlobal('fetch', vi.fn(handler))
  }

  function response(status: number, body: unknown, headers: Record<string, string> = {}): unknown {
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: { get: (name: string) => headers[name] ?? null },
      json: async () => body,
    }
  }

  it('lists accounts from the practice host with the bearer token', async () => {
    let seenUrl = ''
    let seenAuth = ''
    stubFetch((url, init) => {
      seenUrl = url
      seenAuth = (init?.headers as Record<string, string>)?.['Authorization'] ?? ''
      return response(200, { accounts: [{ id: '101-001-1-001' }] })
    })
    const client = new OandaHttpClient()
    const accounts = await client.listAccounts(CREDENTIAL)
    expect(accounts.ok && accounts.value).toEqual(['101-001-1-001'])
    expect(seenUrl).toBe('https://api-fxpractice.oanda.com/v3/accounts')
    expect(seenAuth).toBe('Bearer token-1234')
    const live = await client.listAccounts({ token: 't', environment: 'live' })
    expect(live.ok).toBe(true)
    expect(seenUrl).toBe('https://api-fxtrade.oanda.com/v3/accounts')
  })

  it('turns a 401 into the token-rejection message naming the environment', async () => {
    stubFetch(() => response(401, { errorMessage: 'Insufficient authorization' }))
    const client = new OandaHttpClient()
    const accounts = await client.listAccounts(CREDENTIAL)
    expect(accounts.ok).toBe(false)
    if (!accounts.ok) {
      expect(accounts.error.message).toContain('rejected the token for the practice environment')
    }
  })

  it('parses mid candles with string prices and carries the complete flag', async () => {
    let seenUrl = ''
    stubFetch((url) => {
      seenUrl = url
      return response(200, {
        candles: [
          {
            complete: true,
            volume: 42,
            time: '2026-12-31T09:00:00.000000000Z',
            mid: { o: '1.0900', h: '1.0950', l: '1.0880', c: '1.0940' },
          },
          {
            complete: false,
            volume: 3,
            time: '2026-12-31T10:00:00.000000000Z',
            mid: { o: '1.0940', h: '1.0960', l: '1.0930', c: '1.0955' },
          },
        ],
      })
    })
    const client = new OandaHttpClient()
    const candles = await client.fetchCandles(CREDENTIAL, {
      instrument: 'EUR_USD',
      granularity: 'H1',
      count: 2,
    })
    expect(candles.ok).toBe(true)
    if (candles.ok) {
      expect(candles.value[0]?.close).toBe(1.094)
      expect(candles.value[0]?.volume).toBe(42)
      expect(candles.value[1]?.complete).toBe(false)
    }
    expect(seenUrl).toContain('/v3/instruments/EUR_USD/candles?')
    expect(seenUrl).toContain('price=M')
    expect(seenUrl).toContain('granularity=H1')
    expect(seenUrl).toContain('count=2')
  })

  it('pins calendar granularities to UTC alignment', async () => {
    let seenUrl = ''
    stubFetch((url) => {
      seenUrl = url
      return response(200, { candles: [] })
    })
    const client = new OandaHttpClient()
    await client.fetchCandles(CREDENTIAL, { instrument: 'EUR_USD', granularity: 'D', count: 5 })
    expect(seenUrl).toContain('dailyAlignment=0')
    expect(seenUrl).toContain('alignmentTimezone=UTC')
    expect(seenUrl).toContain('weeklyAlignment=Monday')
  })

  it('backs off once on a 429 and surfaces the second one honestly', async () => {
    let calls = 0
    stubFetch(() => {
      calls += 1
      return calls === 1
        ? response(429, {}, { 'Retry-After': '0' })
        : response(200, { accounts: [{ id: 'a1' }] })
    })
    const client = new OandaHttpClient()
    const recovered = await client.listAccounts(CREDENTIAL)
    expect(recovered.ok).toBe(true)
    expect(calls).toBe(2)

    stubFetch(() => response(429, {}, { 'Retry-After': '0' }))
    const limited = await client.listAccounts(CREDENTIAL)
    expect(limited.ok).toBe(false)
    if (!limited.ok) {
      expect(limited.error.message).toContain('rate limit')
    }
  })
})
