// Host-data supply (pine parity Gap 1) and the max_bars_back floor
// (Gap 3): the two-pass signals, the runner's supply path, and the
// static guard — all through the app's own runner over synthetic
// series whose expected values are computable by hand. The engine
// behaviours these pin were probe-verified against the installed
// openpinescript on 2026-12-30 (SPEC appendix); the probes' numbers
// are the expectations below.

import { describe, expect, it } from 'vitest'

import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineHostData } from '../packages/shared/src/pine-host-data-interface.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import {
  appSymbolForRequest,
  appTimeframeForPine,
  completedBarsOnly,
  maxBarsBackViolation,
  parseMissingSecurities,
  requestDataLimitation,
  REQUEST_DATA_LIMITATION,
} from '../packages/shared/src/pine-host-data.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
const START_MS = Date.UTC(2026, 0, 5, 0, 0, 0) // Monday 2026-01-05 00:00 UTC

/** Hourly bars; bar i closes at 100 + i so every value names its bar. */
function hourly(count: number, base = 100): PineCandle[] {
  return Array.from({ length: count }, (_, i) => ({
    time: START_MS + i * HOUR_MS,
    open: base + i,
    high: base + i + 1,
    low: base + i - 1,
    close: base + i,
    volume: 10,
  }))
}

/** Daily bars from the same Monday; day i closes at 1000 + i. */
function daily(count: number): PineCandle[] {
  return Array.from({ length: count }, (_, i) => ({
    time: START_MS + i * DAY_MS,
    open: 1000 + i,
    high: 1001 + i,
    low: 999 + i,
    close: 1000 + i,
    volume: 100,
  }))
}

function run(
  source: string,
  candles: readonly PineCandle[],
  hostData?: PineHostData,
): PineRunResult {
  return runPineScript({
    protocolVersion: PINE_PROTOCOL_VERSION,
    source,
    symbol: 'BTCUSDT',
    timeframe: '60',
    candles,
    inputs: {},
    ...(hostData !== undefined ? { hostData } : {}),
  })
}

function values(result: PineRunResult, title: string): Array<number | null> {
  const series = result.series.find((candidate) => candidate.title === title)
  if (!series) throw new Error(`series "${title}" missing from the run result`)
  return series.data.map((point) => (point === null ? null : (point.value ?? null)))
}

const OTHER_SYMBOL_DAILY = `//@version=5
indicator("other symbol")
v = request.security("NASDAQ:AAPL", "D", close)
plot(v, "sec")`

describe('parseMissingSecurities', () => {
  it("reads the engine's unsupplied-security warnings, deduped, ignoring the rest", () => {
    const warnings = [
      'no data was supplied for NASDAQ:AAPL at timeframe D: what the script requested from it is na (empty for request.security_lower_tf) — call Session.provideData("NASDAQ:AAPL", "D", candles)',
      'some unrelated warning',
      'no data was supplied for NASDAQ:AAPL at timeframe D: what the script requested from it is na (empty for request.security_lower_tf) — call Session.provideData("NASDAQ:AAPL", "D", candles)',
      'no data was supplied for BTCUSDT at timeframe 15: what the script requested from it is na (empty for request.security_lower_tf) — call Session.provideData("BTCUSDT", "15", candles)',
    ]
    expect(parseMissingSecurities(warnings)).toEqual([
      { symbol: 'NASDAQ:AAPL', timeframe: 'D' },
      { symbol: 'BTCUSDT', timeframe: '15' },
    ])
  })
})

describe('symbol and timeframe mapping', () => {
  it('strips the exchange prefix from TradingView spellings', () => {
    expect(appSymbolForRequest('NASDAQ:AAPL')).toBe('AAPL')
    expect(appSymbolForRequest('BINANCE:BTCUSDT')).toBe('BTCUSDT')
    expect(appSymbolForRequest('AAPL')).toBe('AAPL')
  })

  it('maps Pine timeframe spellings onto the app ladder', () => {
    expect(appTimeframeForPine('D')).toBe('1d')
    expect(appTimeframeForPine('1D')).toBe('1d')
    expect(appTimeframeForPine('W')).toBe('1w')
    expect(appTimeframeForPine('M')).toBe('1M')
    expect(appTimeframeForPine('60')).toBe('1h')
    expect(appTimeframeForPine('240')).toBe('4h')
    expect(appTimeframeForPine('15')).toBe('15m')
    expect(appTimeframeForPine('1')).toBe('1m')
    expect(appTimeframeForPine('45')).toBeUndefined()
    expect(appTimeframeForPine('1S')).toBeUndefined()
  })
})

describe('completedBarsOnly', () => {
  it('keeps only bars whose period ended by the horizon', () => {
    const bars = daily(3)
    // Horizon at the end of day 1: day 2's bar has not completed.
    expect(completedBarsOnly(bars, DAY_MS, START_MS + 2 * DAY_MS)).toEqual([bars[0], bars[1]])
  })
})

describe('host-data supply through the runner', () => {
  it("serves another symbol's daily series, causally aligned", () => {
    const result = run(OTHER_SYMBOL_DAILY, hourly(48), {
      securities: [{ symbol: 'NASDAQ:AAPL', timeframe: 'D', candles: daily(4) }],
    })
    expect(result.errors).toEqual([])
    expect(result.warnings).toEqual([])
    const delivered = values(result, 'sec')
    // Na until day 0 completes; its close (1000) lands on day 0's
    // last hourly bar (index 23) and holds until day 1 completes at
    // index 47 — the same causal rule the derived-HTF pin documents.
    expect(delivered.slice(0, 23)).toEqual(Array(23).fill(null))
    expect(delivered[23]).toBe(1000)
    expect(delivered[46]).toBe(1000)
    expect(delivered[47]).toBe(1001)
  })

  it('keys supply by the requested spelling: a bare-symbol supply does not answer an exchange-prefixed request', () => {
    const result = run(OTHER_SYMBOL_DAILY, hourly(48), {
      securities: [{ symbol: 'AAPL', timeframe: 'D', candles: daily(4) }],
    })
    expect(values(result, 'sec')).toEqual(Array(48).fill(null))
    expect(parseMissingSecurities(result.warnings)).toEqual([
      { symbol: 'NASDAQ:AAPL', timeframe: 'D' },
    ])
  })

  it('never lets a supplied forming bar leak into earlier chart bars', () => {
    const poisoned = daily(2)
    const dayOne = poisoned[1]
    if (dayOne === undefined) {
      throw new Error('daily fixture is missing its second bar')
    }
    const forming: PineCandle = { ...dayOne, close: 9999, high: 10000 }
    const dayZero = poisoned[0]
    if (dayZero === undefined) {
      throw new Error('daily fixture is missing its first bar')
    }
    const result = run(OTHER_SYMBOL_DAILY, hourly(30), {
      securities: [{ symbol: 'NASDAQ:AAPL', timeframe: 'D', candles: [dayZero, forming] }],
    })
    const delivered = values(result, 'sec')
    // The chart ends inside day 1, so day 1's close — poisoned or
    // not — is never visible; day 0's close lands at index 23.
    expect(delivered).not.toContain(9999)
    expect(delivered[23]).toBe(1000)
    expect(delivered[29]).toBe(1000)
  })

  it('serves intrabar detail to request.security_lower_tf', () => {
    const fifteen: PineCandle[] = Array.from({ length: 48 * 4 }, (_, i) => ({
      time: START_MS + i * 900_000,
      open: 200 + i,
      high: 201 + i,
      low: 199 + i,
      close: 200 + i,
      volume: 5,
    }))
    const result = run(
      `//@version=5
indicator("ltf")
arr = request.security_lower_tf(syminfo.tickerid, "15", close)
plot(array.size(arr), "n")
plot(array.size(arr) > 0 ? array.get(arr, 0) : na, "first")`,
      hourly(48),
      { securities: [{ symbol: 'BTCUSDT', timeframe: '15', candles: fifteen }] },
    )
    expect(result.errors).toEqual([])
    // Four 15m bars inside every hourly bar; the first intrabar of
    // hour i is 15m bar 4i, closing at 200 + 4i.
    expect(values(result, 'n')).toEqual(Array(48).fill(4))
    expect(values(result, 'first')).toEqual(Array.from({ length: 48 }, (_, i) => 200 + 4 * i))
  })

  it('serves a lower timeframe to plain request.security as its last intrabar', () => {
    const fifteen: PineCandle[] = Array.from({ length: 48 * 4 }, (_, i) => ({
      time: START_MS + i * 900_000,
      open: 200 + i,
      high: 201 + i,
      low: 199 + i,
      close: 200 + i,
      volume: 5,
    }))
    const result = run(
      `//@version=5
indicator("ltf plain")
v = request.security(syminfo.tickerid, "15", close)
plot(v, "sec")`,
      hourly(48),
      { securities: [{ symbol: 'BTCUSDT', timeframe: '15', candles: fifteen }] },
    )
    // Hour i reads its final 15m bar: index 4i + 3, close 203 + 4i.
    expect(values(result, 'sec')).toEqual(Array.from({ length: 48 }, (_, i) => 203 + 4 * i))
  })

  it("serves another symbol at the chart's own timeframe", () => {
    const result = run(
      `//@version=5
indicator("same tf")
v = request.security("NASDAQ:AAPL", "60", close)
plot(v, "sec")`,
      hourly(4),
      { securities: [{ symbol: 'NASDAQ:AAPL', timeframe: '60', candles: hourly(4, 500) }] },
    )
    expect(values(result, 'sec')).toEqual([500, 501, 502, 503])
  })

  it('books a foreign-currency strategy at the supplied rate and drops the warning', () => {
    const source = `//@version=5
strategy("fx", currency = currency.EUR, initial_capital = 10000, default_qty_type = strategy.fixed, default_qty_value = 10)
if bar_index == 0
    strategy.entry("L", strategy.long)
if bar_index == 2
    strategy.close("L")`
    const unsupplied = run(source, hourly(6))
    expect(unsupplied.warnings.some((warning) => warning.includes('no rate was supplied'))).toBe(
      true,
    )
    expect(unsupplied.summary?.netProfit).toBe(20)

    const supplied = run(source, hourly(6), {
      currencyRates: [
        { from: 'USD', to: 'EUR', samples: [{ time: START_MS - DAY_MS, value: 0.5 }] },
      ],
    })
    expect(supplied.warnings).toEqual([])
    // Entry fills at bar 1's open (101), exit at bar 3's open (103):
    // 2 points x 10 contracts = 20 USD, booked at 0.5 = 10 EUR.
    expect(supplied.summary?.netProfit).toBe(10)
  })
})

describe('the request-data limitation', () => {
  it("rewrites the engine's financial failure into the named limitation", () => {
    const rewritten = requestDataLimitation({
      phase: 'runtime',
      severity: 'error',
      message:
        'request.financial: no data was supplied for \'BTCUSDT|TOTAL_REVENUE|FQ\'. This engine cannot fetch it from TradingView — provide it with ctx.provideRequestData("financial", "BTCUSDT|TOTAL_REVENUE|FQ", samples).',
    })
    expect(rewritten?.message).toContain(REQUEST_DATA_LIMITATION)
    expect(rewritten?.message).toContain('TOTAL_REVENUE')
    expect(rewritten?.message).not.toContain('provide it with')
  })

  it('leaves unrelated errors untouched', () => {
    expect(
      requestDataLimitation({ phase: 'runtime', severity: 'error', message: 'some other failure' }),
    ).toBeUndefined()
  })

  it("surfaces through the runner as the limitation, not the engine's instruction", () => {
    const result = run(
      `//@version=5
indicator("fin")
rev = request.financial(syminfo.tickerid, "TOTAL_REVENUE", "FQ")
plot(rev, "rev")`,
      hourly(4),
    )
    expect(result.series).toEqual([])
    const messages = result.errors.map((error) => error.message).join('\n')
    expect(messages).toContain(REQUEST_DATA_LIMITATION)
    expect(messages).not.toContain('provide it with ctx.provideRequestData')
  })
})

describe('maxBarsBackViolation (the Gap 3 static floor)', () => {
  it('flags a constant read past a declared buffer', () => {
    const source = `//@version=5
indicator("x")
float v = close
max_bars_back(v, 500)
plot(v[550])`
    expect(maxBarsBackViolation(source)).toEqual({
      series: 'v',
      offset: 550,
      buffer: 500,
      line: 5,
    })
  })

  it('accepts reads inside the declared buffer', () => {
    const source = `//@version=5
indicator("x")
float v = close
max_bars_back(v, 500)
plot(v[500])`
    expect(maxBarsBackViolation(source)).toBeUndefined()
  })

  it('applies the declaration parameter to every series', () => {
    const source = `//@version=5
indicator("x", max_bars_back = 100)
plot(close[101])`
    expect(maxBarsBackViolation(source)?.offset).toBe(101)
  })

  it('ignores dynamic offsets, strings and comments', () => {
    const source = `//@version=5
indicator("x")
float v = close
max_bars_back(v, 10)
n = 500
// v[999] in a comment is not a read
s = "v[999]"
plot(v[n])`
    expect(maxBarsBackViolation(source)).toBeUndefined()
  })

  it('says nothing when no buffer is declared', () => {
    const source = `//@version=5
indicator("x")
plot(close[5500])`
    expect(maxBarsBackViolation(source)).toBeUndefined()
  })

  it('refuses the run through the runner with an RE10143 error', () => {
    const result = run(
      `//@version=5
indicator("x")
float v = close
max_bars_back(v, 500)
plot(v[550], "deep")`,
      hourly(600),
    )
    expect(result.series).toEqual([])
    expect(
      result.errors.some(
        (error) => error.message.includes('RE10143') && error.severity === 'error',
      ),
    ).toBe(true)
  })
})
