// Every free-pack script must run through the app's own Pine path with
// no errors over the reference data set, and must produce the series /
// drawing counts recorded when the pack was ported. The counts pin the
// shipped sources: editing a .pine file under apps/web/src/pine/free-pack
// changes the author's script (or, for the five strategy readings, the
// programme's tested reading), so a count change here is a deliberate
// act, never drift. The strategies are additionally pinned on
// their closed-trade counts and on determinism: two runs over the same
// data must agree on everything except the wall-clock elapsedMs.
//
// Reference data: the engine-test BTCUSDT 1h candles (2,000 bars), the
// same file the corpus baseline runs against.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'
import {
  EMA_CROSS_EXAMPLE,
  FREE_PACK_SCRIPTS,
  SAMPLE_SCRIPTS,
} from '../apps/web/src/pine/sample-scripts.js'
import { type PackRiskNote } from '../apps/web/src/pine/pack-risk-note.type.js'
import { scriptKindOf, type ScriptKind } from '../apps/web/src/pine/script-kind.js'

const CSV = join(homedir(), 'workspace/tv-clone/engine-test/candles_btcusdt_1h.csv')

function loadCandles(): PineCandle[] {
  return readFileSync(CSV, 'utf8')
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => {
      const [time, open, high, low, close, volume] = line.split(',')
      return {
        time: Date.parse(time as string),
        open: Number(open),
        high: Number(high),
        low: Number(low),
        close: Number(close),
        volume: Number(volume),
      }
    })
}

const EXPECTED: Readonly<Record<string, { series: number; drawings: number }>> = {
  'pack-squeeze-momentum': { series: 2, drawings: 0 },
  'pack-ut-bot-alerts': { series: 4, drawings: 0 },
  'pack-msb-order-block': { series: 0, drawings: 204 },
  'pack-sr-channels': { series: 6, drawings: 6 },
  'pack-high-volume-boxes': { series: 4, drawings: 44 },
  'pack-volume-profile-fixed-range': { series: 0, drawings: 50 },
  'pack-adx-di': { series: 4, drawings: 0 },
  'pack-alphatrend': { series: 4, drawings: 0 },
  'pack-supertrend': { series: 7, drawings: 0 },
  'pack-pivot-point-supertrend': { series: 8, drawings: 0 },
  'pack-macd-zero-cross-state': { series: 2, drawings: 0 },
  'pack-candlestick-trend-confirmed': { series: 1, drawings: 0 },
  'pack-pivot-filtered-break': { series: 2, drawings: 0 },
  'pack-hull-suite-state': { series: 1, drawings: 0 },
  'pack-parabolic-sar-state': { series: 1, drawings: 0 },
  'pack-ajma-state-house-risk': { series: 3, drawings: 0 },
  'pack-coral-state-house-risk': { series: 3, drawings: 0 },
  'pack-cdf-follow-house-risk': { series: 5, drawings: 0 },
  'pack-wvf-up-follow-house-risk': { series: 3, drawings: 0 },
  'pack-blackman-state-house-risk': { series: 3, drawings: 0 },
  'pack-asc-state-lag3-house-risk': { series: 6, drawings: 0 },
  'pack-alac-break2-house-risk': { series: 5, drawings: 0 },
  'pack-pivot-point-supertrend-strategy-house-risk': { series: 10, drawings: 0 },
  'pack-macd-zero-cross-state-house-risk': { series: 4, drawings: 0 },
  'pack-candlestick-trend-confirmed-house-risk': { series: 3, drawings: 0 },
  'pack-pivot-filtered-break-house-risk': { series: 4, drawings: 0 },
  'pack-hull-suite-state-house-risk': { series: 3, drawings: 0 },
  'pack-parabolic-sar-state-house-risk': { series: 3, drawings: 0 },
}

// The pack's strategies — the five programme readings — pinned on
// the closed trades the tester run produces over the reference
// data and on whether the window ends with a position still open.
// The five readings' counts were re-pinned on 2026-12-30, when
// their exits changed from the batch-era house geometry to the
// SlTp library's locked ATR mode (Simon's call: the public
// examples carry an example risk management from his SlTp
// library, not the house geometry). The one author-port strategy
// (LTB's Pivot Point SuperTrend strategy, no risk management of
// its own) left the pack on 2027-01-02 on Simon's order; its
// House Risk Edition remains.
const STRATEGY_EXPECTED: Readonly<Record<string, { trades: number; openPosition: boolean }>> = {
  'pack-macd-zero-cross-state': { trades: 33, openPosition: false },
  'pack-candlestick-trend-confirmed': { trades: 66, openPosition: true },
  'pack-pivot-filtered-break': { trades: 10, openPosition: false },
  'pack-hull-suite-state': { trades: 37, openPosition: false },
  'pack-parabolic-sar-state': { trades: 60, openPosition: true },
  // The four near-miss editions (added 2027-01-01, research jobs
  // 335/346/348/345, all filed Tier 2): the programme's tested
  // readings of Loxx's ATR-Adaptive JMA, LazyBear's Coral Trend,
  // Kocurekc's CDF and Capissimo's VIX Fix UP leg, each with the
  // house risk geometry (fill-anchored stop/target, trailing stop,
  // 1% risk sizing). Their counts were verified against the coded
  // geometry when they were built: every entry fills at the next
  // bar's open, every exit fills at the exit bar's close
  // (close-cross), the VIX Fix edition's trades are all short, and
  // the three state readings trade both sides, short-led as filed.
  'pack-ajma-state-house-risk': { trades: 120, openPosition: true },
  'pack-coral-state-house-risk': { trades: 114, openPosition: true },
  'pack-cdf-follow-house-risk': { trades: 98, openPosition: true },
  'pack-wvf-up-follow-house-risk': { trades: 88, openPosition: false },
  // The three licence-ruling editions (added 2027-01-02, research
  // jobs 340/334/338, all filed Tier 2), admitted after Simon's
  // licence ruling of 2027-01-02 (no licence marker on a
  // TradingView open-source publication means MPL-2.0 by default):
  // the Blackman state reading (anonymous study), the ASC lag-3
  // state reading (built on Simon's explicit decision, degenerate
  // construction caveat in its header) and the ALAC break-2
  // reading (the imported ma_ library is itself a TV open-source
  // publication; its two used functions are inlined at the filed
  // SMMA setting). Verified when built: every entry fills at the
  // next bar's open, every exit at the exit bar's close; the ALAC
  // channel was additionally cross-checked against the programme's
  // fidelity-gated port on the same candles — six of its eight
  // break events fill here, the other two fell inside an open
  // trade and were correctly skipped.
  'pack-blackman-state-house-risk': { trades: 116, openPosition: true },
  'pack-asc-state-lag3-house-risk': { trades: 121, openPosition: true },
  'pack-alac-break2-house-risk': { trades: 6, openPosition: false },
  // The six House Risk Editions (added 2027-01-01): same entries as
  // their originals, house risk geometry (fill-anchored stop/target,
  // trailing stop, 1% risk sizing). Their counts were verified trade
  // by trade against the coded geometry when they shipped: entries
  // fill at the next bar's open, the target sits exactly 1.25 stop
  // distances from the fill, exits are the closes through the plotted
  // stop/target levels, and the sized quantity risks the set share
  // of equity (or less where the no-leverage cap binds).
  'pack-pivot-point-supertrend-strategy-house-risk': { trades: 29, openPosition: false },
  'pack-macd-zero-cross-state-house-risk': { trades: 47, openPosition: false },
  'pack-candlestick-trend-confirmed-house-risk': { trades: 83, openPosition: true },
  'pack-pivot-filtered-break-house-risk': { trades: 11, openPosition: false },
  'pack-hull-suite-state-house-risk': { trades: 52, openPosition: false },
  'pack-parabolic-sar-state-house-risk': { trades: 68, openPosition: false },
}

describe('free pack scripts run clean through the app runner', () => {
  const candles = loadCandles()

  it('pack contains exactly the expected scripts', () => {
    expect(FREE_PACK_SCRIPTS.map((script) => script.id).sort()).toEqual(
      Object.keys(EXPECTED).sort(),
    )
  })

  // Simon removed the two ChrisMoody author ports on 2026-12-30
  // ("die sind halt echt sauschlecht"); neither id comes back
  // without his word. The pack was 16 after the removal; the six
  // House Risk Editions of the programme readings and the four
  // near-miss strategy editions added on 2027-01-01 bring it to
  // 26, and the three licence-ruling editions of 2027-01-02
  // (Blackman, ASC, ALAC) bring it to 29. The LTB Pivot Point
  // SuperTrend strategy (the pack's one strategy with no risk
  // management of its own) left on 2027-01-02 on Simon's order,
  // bringing it to 28.
  // A layout that still references one of the removed ports keeps
  // working from its stored source — the session test pins that
  // degradation.
  it('the removed ChrisMoody ports stay out of the pack', () => {
    const ids = FREE_PACK_SCRIPTS.map((script) => script.id)
    expect(ids).toHaveLength(28)
    expect(ids).not.toContain('pack-macd-custom-mtf')
    expect(ids).not.toContain('pack-cm-ultimate-ma-mtf-v4')
  })

  it('no pack strategy lacks risk management of its own', () => {
    // Simon's order (2027-01-02): the pack offers no strategy
    // whose exits carry no stop loss, no take profit and no
    // trailing stop. Every strategy entry carries at least the
    // example exits; the 'no-hard-risk' label has no bearer.
    for (const script of FREE_PACK_SCRIPTS) {
      expect(script.riskNote, script.id).not.toBe('no-hard-risk')
      if (script.source.includes('strategy(')) {
        expect(['example-risk', 'house-risk'], script.id).toContain(script.riskNote)
      }
    }
    expect(FREE_PACK_SCRIPTS.map((script) => script.id)).not.toContain(
      'pack-pivot-point-supertrend-strategy',
    )
  })

  for (const script of FREE_PACK_SCRIPTS) {
    it(script.id, { timeout: 240_000 }, () => {
      const result = runPineScript({
        protocolVersion: PINE_PROTOCOL_VERSION,
        source: script.source,
        symbol: 'BTCUSDT',
        timeframe: '60',
        candles,
        inputs: {},
      })
      const expected = EXPECTED[script.id] as { series: number; drawings: number }
      expect(result.errors).toEqual([])
      expect(result.barsProcessed).toBe(candles.length)
      expect(result.series.length).toBe(expected.series)
      expect(result.drawings.length).toBe(expected.drawings)
    })
  }
})

describe('free pack strategies produce complete, deterministic tester runs', () => {
  const candles = loadCandles()
  const strategies = FREE_PACK_SCRIPTS.filter((script) => script.id in STRATEGY_EXPECTED)

  it('pack contains exactly the expected strategies', () => {
    expect(strategies.map((script) => script.id).sort()).toEqual(
      Object.keys(STRATEGY_EXPECTED).sort(),
    )
  })

  // elapsedMs is wall-clock, not strategy output; everything else in
  // the result must be identical between two runs over the same data.
  const fingerprint = (result: unknown): string =>
    JSON.stringify(result, (key, value) => (key === 'elapsedMs' ? undefined : value))

  for (const script of strategies) {
    it(script.id, { timeout: 240_000 }, () => {
      const run = (): ReturnType<typeof runPineScript> =>
        runPineScript({
          protocolVersion: PINE_PROTOCOL_VERSION,
          source: script.source,
          symbol: 'BTCUSDT',
          timeframe: '60',
          candles,
          inputs: {},
        })
      const first = run()
      const second = run()
      const expected = STRATEGY_EXPECTED[script.id] as {
        trades: number
        openPosition: boolean
      }
      expect(first.errors).toEqual([])
      expect(first.barsProcessed).toBe(candles.length)
      expect(first.trades.length).toBe(expected.trades)
      expect(first.openPosition !== undefined).toBe(expected.openPosition)
      expect(fingerprint(second)).toBe(fingerprint(first))
    })
  }
})

// The picker's kind marks and metadata lines are pinned here so the
// no-fabrication rule is mechanical, not a promise: the kind must
// match the source's own declaration, the parameters string must
// match the recorded shipped defaults exactly, every number in it
// must occur in the shipped source, symbols/timeframes stay unset
// (no original in the pack states either), and no field may carry
// performance language.
const EXPECTED_KIND: Readonly<Record<string, ScriptKind>> = {
  'pack-squeeze-momentum': 'indicator',
  'pack-ut-bot-alerts': 'indicator',
  'pack-msb-order-block': 'indicator',
  'pack-sr-channels': 'indicator',
  'pack-high-volume-boxes': 'indicator',
  'pack-volume-profile-fixed-range': 'indicator',
  'pack-adx-di': 'indicator',
  'pack-alphatrend': 'indicator',
  'pack-supertrend': 'indicator',
  'pack-pivot-point-supertrend': 'indicator',
  'pack-macd-zero-cross-state': 'strategy',
  'pack-candlestick-trend-confirmed': 'strategy',
  'pack-pivot-filtered-break': 'strategy',
  'pack-hull-suite-state': 'strategy',
  'pack-parabolic-sar-state': 'strategy',
  'pack-ajma-state-house-risk': 'strategy',
  'pack-coral-state-house-risk': 'strategy',
  'pack-cdf-follow-house-risk': 'strategy',
  'pack-wvf-up-follow-house-risk': 'strategy',
  'pack-blackman-state-house-risk': 'strategy',
  'pack-asc-state-lag3-house-risk': 'strategy',
  'pack-alac-break2-house-risk': 'strategy',
  'pack-pivot-point-supertrend-strategy-house-risk': 'strategy',
  'pack-macd-zero-cross-state-house-risk': 'strategy',
  'pack-candlestick-trend-confirmed-house-risk': 'strategy',
  'pack-pivot-filtered-break-house-risk': 'strategy',
  'pack-hull-suite-state-house-risk': 'strategy',
  'pack-parabolic-sar-state-house-risk': 'strategy',
}

const EXPECTED_PARAMETERS: Readonly<Record<string, string>> = {
  'pack-squeeze-momentum': 'BB Length 20 · BB MultFactor 2.0 · KC Length 20 · KC MultFactor 1.5',
  'pack-ut-bot-alerts': 'Key Value 1 · ATR Period 10',
  'pack-msb-order-block': 'ZigZag Length 9 · Fib Factor 0.33',
  'pack-sr-channels': 'Pivot Period 10 · Max Channel Width 5% · Max S/R 6 · Loopback 290',
  'pack-high-volume-boxes': 'Lookback Period 20 · Delta Volume Filter Length 2 · Box Width 1',
  'pack-volume-profile-fixed-range': 'Number of Bars 150 · Row Size 24 · Value Area 70%',
  'pack-adx-di': 'Length 14 · Threshold 20',
  'pack-alphatrend': 'Multiplier 1 · Common Period 14',
  'pack-supertrend': 'ATR Period 10 · ATR Multiplier 3.0',
  'pack-pivot-point-supertrend': 'Pivot Point Period 2 · ATR Factor 3 · ATR Period 10',
  'pack-macd-zero-cross-state': 'Fast 12 · Slow 26 · SlTp ATR Stop 2.0×ATR(14) · Target 1.25×Stop',
  'pack-candlestick-trend-confirmed':
    'Hull Confirmation 20 · MACD 12/26/9 · SlTp ATR Stop 2.0×ATR(14) · Target 1.25×Stop',
  'pack-pivot-filtered-break':
    'Mode Break · Monthly Pivots · SlTp ATR Stop 2.0×ATR(14) · Target 1.25×Stop',
  'pack-hull-suite-state': 'Mode HMA · Length 55 · SlTp ATR Stop 2.0×ATR(14) · Target 1.25×Stop',
  'pack-parabolic-sar-state':
    'SAR Start 0.02 · Increment 0.02 · Max 0.20 · SlTp ATR Stop 2.0×ATR(14) · Target 1.25×Stop',
  'pack-ajma-state-house-risk':
    'Period 14 · Jurik Phase 0 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Risk 1.0%',
  'pack-coral-state-house-risk':
    'Smoothing Period 21 · Constant D 0.4 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Risk 1.0%',
  'pack-cdf-follow-house-risk':
    'Look Back 5 · Sample 5/88 · Range 0.20 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Risk 1.0%',
  'pack-wvf-up-follow-house-risk':
    'Period 22 · Bands 20 · Mult 2.0 · Percentile 0.85 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Risk 1.0%',
  'pack-blackman-state-house-risk':
    'Length 100 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Risk 1.0%',
  'pack-asc-state-lag3-house-risk':
    'Smoothing 6 · RSI Length 14 · Lag 3 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Risk 1.0%',
  'pack-alac-break2-house-risk':
    'Auto Length · Mult 1.0 · Step 1.5 · SMMA · House Stop 2.0×ATR(14) · Target 1.25×Stop · Risk 1.0%',
  'pack-pivot-point-supertrend-strategy-house-risk':
    'Pivot Point Period 2 · ATR Factor 3 · ATR Period 10 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Trailing Stop · Risk 1% per Trade',
  'pack-macd-zero-cross-state-house-risk':
    'Fast 12 · Slow 26 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Trailing Stop · Risk 1% per Trade',
  'pack-candlestick-trend-confirmed-house-risk':
    'Hull Confirmation 20 · MACD 12/26/9 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Trailing Stop · Risk 1% per Trade',
  'pack-pivot-filtered-break-house-risk':
    'Mode Break · Monthly Pivots · House Stop 2.0×ATR(14) · Target 1.25×Stop · Trailing Stop · Risk 1% per Trade',
  'pack-hull-suite-state-house-risk':
    'Mode HMA · Length 55 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Trailing Stop · Risk 1% per Trade',
  'pack-parabolic-sar-state-house-risk':
    'SAR Start 0.02 · Increment 0.02 · Max 0.20 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Trailing Stop · Risk 1% per Trade',
}

// The risk label each entry shows in the picker and the catalogue,
// pinned so a label cannot quietly soften: studies carry no orders
// and no risk management, the author strategy carries no hard exits,
// the five programme readings carry the example exits, and only the
// six editions carry the house geometry.
const EXPECTED_RISK_NOTE: Readonly<Record<string, PackRiskNote>> = {
  'pack-squeeze-momentum': 'indicator',
  'pack-ut-bot-alerts': 'signal-indicator',
  'pack-msb-order-block': 'signal-indicator',
  'pack-sr-channels': 'signal-indicator',
  'pack-high-volume-boxes': 'indicator',
  'pack-volume-profile-fixed-range': 'indicator',
  'pack-adx-di': 'indicator',
  'pack-alphatrend': 'signal-indicator',
  'pack-supertrend': 'signal-indicator',
  'pack-pivot-point-supertrend': 'signal-indicator',
  'pack-macd-zero-cross-state': 'example-risk',
  'pack-candlestick-trend-confirmed': 'example-risk',
  'pack-pivot-filtered-break': 'example-risk',
  'pack-hull-suite-state': 'example-risk',
  'pack-parabolic-sar-state': 'example-risk',
  'pack-pivot-point-supertrend-strategy-house-risk': 'house-risk',
  'pack-macd-zero-cross-state-house-risk': 'house-risk',
  'pack-candlestick-trend-confirmed-house-risk': 'house-risk',
  'pack-pivot-filtered-break-house-risk': 'house-risk',
  'pack-hull-suite-state-house-risk': 'house-risk',
  'pack-parabolic-sar-state-house-risk': 'house-risk',
  'pack-ajma-state-house-risk': 'house-risk',
  'pack-coral-state-house-risk': 'house-risk',
  'pack-cdf-follow-house-risk': 'house-risk',
  'pack-wvf-up-follow-house-risk': 'house-risk',
  'pack-blackman-state-house-risk': 'house-risk',
  'pack-asc-state-lag3-house-risk': 'house-risk',
  'pack-alac-break2-house-risk': 'house-risk',
}

const PERFORMANCE_LANGUAGE =
  /\b(best|profit|profits|edge|guarantee|guaranteed|returns?|win rate)\b/i

describe('free pack picker kind marks and recommendation metadata', () => {
  it("every pack entry's kind matches its own declaration", () => {
    for (const script of FREE_PACK_SCRIPTS) {
      expect(scriptKindOf(script.source), script.id).toBe(EXPECTED_KIND[script.id])
    }
  })

  it("every pack entry's risk note matches its pinned label", () => {
    for (const script of FREE_PACK_SCRIPTS) {
      expect(script.riskNote, script.id).toBe(EXPECTED_RISK_NOTE[script.id])
    }
  })

  it('sample kinds resolve from their declarations', () => {
    const byId = new Map(SAMPLE_SCRIPTS.map((entry) => [entry.id, scriptKindOf(entry.source)]))
    expect(byId.get('ema-rsi')).toBe('indicator')
    expect(byId.get('ema-cross-strategy')).toBe('strategy')
    expect(byId.get('ema-50-200-strategy')).toBe('strategy')
  })

  it('the starting example runs clean and produces plots and trades', () => {
    const result = runPineScript({
      protocolVersion: PINE_PROTOCOL_VERSION,
      source: EMA_CROSS_EXAMPLE.source,
      symbol: 'BTCUSDT',
      timeframe: '60',
      candles: loadCandles(),
      inputs: {},
    })

    expect(result.errors).toEqual([])
    expect(result.series.map((series) => series.title)).toEqual(['Fast EMA', 'Slow EMA'])
    expect(result.trades.length).toBeGreaterThan(0)
  })

  for (const script of FREE_PACK_SCRIPTS) {
    it(`${script.id} metadata traces to its source`, () => {
      const rec = script.recommendation
      // No original in the pack states a symbol or timeframe
      // recommendation; both fields stay unset rather than filled.
      expect(rec.symbols).toBeUndefined()
      expect(rec.timeframes).toBeUndefined()
      expect(rec.parameters).toBe(EXPECTED_PARAMETERS[script.id])
      // Every number shown must occur in the shipped source: an
      // invented default cannot pass this.
      for (const token of rec.parameters?.match(/\d+(?:\.\d+)?/g) ?? []) {
        expect(script.source.includes(token), `${script.id}: ${token}`).toBe(true)
      }
      for (const field of [rec.symbols, rec.timeframes, rec.parameters]) {
        if (field !== undefined) {
          expect(field).not.toMatch(PERFORMANCE_LANGUAGE)
        }
      }
    })
  }
})

describe('scriptKindOf', () => {
  it('reads the declaration, not the name or the body', () => {
    expect(scriptKindOf('strategy("S", overlay=true)\nstrategy.entry("L", strategy.long)')).toBe(
      'strategy',
    )
    expect(scriptKindOf('indicator("I", overlay=true)')).toBe('indicator')
    expect(scriptKindOf('study("Old", overlay=true)')).toBe('indicator')
    expect(scriptKindOf('library("L")')).toBeUndefined()
    expect(scriptKindOf('plot(close)')).toBeUndefined()
    expect(scriptKindOf('strategy.entry("L", strategy.long)')).toBeUndefined()
  })

  it('ignores commented-out declarations', () => {
    expect(scriptKindOf('// strategy("Old")\nindicator("I")')).toBe('indicator')
  })
})
