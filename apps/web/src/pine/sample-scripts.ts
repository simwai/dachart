// Loading a sample fills the editor draft only; it persists when the
// user saves it.

import adxAndDiSource from './free-pack/adx-and-di-beikabuoyaji.pine?raw'

import ajmaStateHouseRiskSource from './free-pack/ajma-state-house-risk.pine?raw'

import alacBreak2HouseRiskSource from './free-pack/alac-break2-house-risk.pine?raw'

import alphaTrendSource from './free-pack/alphatrend-kivancozbilgic.pine?raw'

import ascStateLag3HouseRiskSource from './free-pack/asc-state-lag3-house-risk.pine?raw'

import blackmanStateHouseRiskSource from './free-pack/blackman-state-house-risk.pine?raw'

import candlestickTrendConfirmedSource from './free-pack/candlestick-trend-confirmed.pine?raw'

import candlestickTrendConfirmedHouseRiskSource from './free-pack/candlestick-trend-confirmed-house-risk.pine?raw'

import cdfFollowHouseRiskSource from './free-pack/cdf-follow-house-risk.pine?raw'

import cmPivotFilteredBreakSource from './free-pack/cm-pivot-filtered-break.pine?raw'

import coralStateHouseRiskSource from './free-pack/coral-state-house-risk.pine?raw'

import pivotFilteredBreakHouseRiskSource from './free-pack/pivot-filtered-break-house-risk.pine?raw'

import highVolumeBoxesSource from './free-pack/high-volume-boxes-chartprime.pine?raw'

import hullSuiteStateSource from './free-pack/hull-suite-state.pine?raw'

import hullSuiteStateHouseRiskSource from './free-pack/hull-suite-state-house-risk.pine?raw'

import macdZeroCrossStateSource from './free-pack/macd-zero-cross-state.pine?raw'

import macdZeroCrossStateHouseRiskSource from './free-pack/macd-zero-cross-state-house-risk.pine?raw'

import msbOrderBlockSource from './free-pack/msb-order-block-emrekb.pine?raw'

import parabolicSarStateSource from './free-pack/parabolic-sar-state.pine?raw'

import parabolicSarStateHouseRiskSource from './free-pack/parabolic-sar-state-house-risk.pine?raw'

import pivotPointSupertrendSource from './free-pack/pivot-point-supertrend-ltb.pine?raw'

import pivotPointSupertrendStrategySource from './free-pack/pivot-point-supertrend-strategy-ltb.pine?raw'

import pivotPointSupertrendStrategyHouseRiskSource from './free-pack/pivot-point-supertrend-strategy-house-risk.pine?raw'

import squeezeMomentumSource from './free-pack/squeeze-momentum-lazybear.pine?raw'

import supertrendSource from './free-pack/supertrend-kivancozbilgic.pine?raw'

import supportResistanceChannelsSource from './free-pack/support-resistance-channels-ltb.pine?raw'

import utBotAlertsSource from './free-pack/ut-bot-alerts-quantnomad.pine?raw'

import volumeProfileFixedRangeSource from './free-pack/volume-profile-fixed-range-ltb.pine?raw'

import wvfUpFollowHouseRiskSource from './free-pack/wvf-up-follow-house-risk.pine?raw'

import { type SampleScript } from './sample-script.interface.js'

import { type FreePackScript } from './free-pack-script.interface.js'

/**
 * The built-in example strategy every user starts from. Kept as a
 * named export because the example layout embeds this exact source;
 * one definition, two surfaces, no drift.
 *
 * Non-repainting by construction: the EMAs and crosses are computed
 * from closed bars only, there is no request.security or lookahead
 * anywhere, and strategy orders fill at the next bar's open (the
 * engine's default fill model), never on the signal bar itself.
 */
export const EMA_50_200_EXAMPLE: SampleScript = {
  id: 'ema-50-200-strategy',
  name: 'Example — EMA 50/200 Strategy',
  source: `//@version=5
// Example strategy: the textbook EMA 50/200 crossover. Long on the
// golden cross, out on the death cross. Signals are computed from
// closed candles only and orders fill at the next bar's open, so the
// strategy does not repaint.
strategy("EMA 50/200", shorttitle="EMA 50/200", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=100)
fastLen = input.int(50, "Fast EMA length", minval=2, maxval=500, group="EMA")
slowLen = input.int(200, "Slow EMA length", minval=2, maxval=1000, group="EMA")
direction = input.string("Long only", "Direction", options=["Long only", "Long and short"], group="Entries", tooltip="Long only buys the golden cross and closes on the death cross. Long and short also goes short on the death cross.")
fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)
plot(fast, "EMA 50", color=color.new(#9a8ac6, 0), linewidth=2)
plot(slow, "EMA 200", color=color.new(#5ca89d, 0), linewidth=2)
goldenCross = ta.crossover(fast, slow)
deathCross = ta.crossunder(fast, slow)
if goldenCross
    strategy.entry("Long", strategy.long)
if deathCross
    if direction == "Long and short"
        strategy.entry("Short", strategy.short)
    else
        strategy.close("Long", comment="Death cross")
`,
}

/**
 * The editor's starting example: compact enough to read at a glance,
 * and a crossover strategy so one Run shows both plots and entry
 * markers. Its signals use completed bars supplied by the editor and
 * fill under the engine's next-bar-open model.
 */
export const EMA_CROSS_EXAMPLE: SampleScript = {
  id: 'ema-cross-strategy',
  name: 'Sample — EMA Cross Strategy',
  source: `//@version=5
// Example script: press Run to plot the EMAs and mark long and short entries.
strategy("EMA Cross Strategy", shorttitle="EMA Cross", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=100)
fastLen = input.int(9, "Fast length", minval=2, maxval=100)
slowLen = input.int(21, "Slow length", minval=2, maxval=200)
fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)
plot(fast, "Fast EMA", color=color.new(#9a8ac6, 0), linewidth=2)
plot(slow, "Slow EMA", color=color.new(#5ca89d, 0), linewidth=2)
if ta.crossover(fast, slow)
    strategy.entry("Long", strategy.long)
if ta.crossunder(fast, slow)
    strategy.entry("Short", strategy.short)
`,
}

export const SAMPLE_SCRIPTS: readonly SampleScript[] = [
  {
    id: 'ema-rsi',
    name: 'Sample — EMA + RSI',
    source: `//@version=5
indicator("EMA + RSI", shorttitle="EMA+RSI", overlay=false)
fastLen = input.int(9, "Fast EMA length", minval=2, maxval=100, group="EMA")
slowLen = input.int(21, "Slow EMA length", minval=2, maxval=200, group="EMA")
rsiLen = input.int(14, "RSI length", minval=2, maxval=50, group="RSI")
showEma = input.bool(true, "Show EMAs on price", group="EMA")
fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)
plot(showEma ? fast : na, "Fast EMA", color=color.new(#9a8ac6, 0), linewidth=2)
plot(showEma ? slow : na, "Slow EMA", color=color.new(#5ca89d, 0), linewidth=2)
plot(ta.rsi(close, rsiLen), "RSI", color=color.new(#c58b93, 0))
hline(70, "Overbought", color=color.new(#787b86, 50))
hline(30, "Oversold", color=color.new(#787b86, 50))
bgcolor(fast > slow ? color.new(#5ca89d, 92) : color.new(#c58b93, 92), title="Trend")
`,
  },
  EMA_CROSS_EXAMPLE,
  EMA_50_200_EXAMPLE,
]

/**
 * The free pack: well-known open-source scripts by their original
 * authors, shipped byte-identical to the published sources (licence
 * and copyright headers included, MPL 2.0 or TradingView's MPL default
 * for header-less publications). The .pine files are the provenance
 * copies; editing one means editing the author's script, so changes
 * belong in a new file, never in place.
 *
 * The five strategy entries at the end are a different kind of member:
 * they are the research programme's own coded readings on well-known
 * indicators (each file's header says exactly that), shipped as the
 * free teaser next to the author ports. No pack name, for either kind,
 * carries a performance or quality claim.
 */
export const FREE_PACK_SCRIPTS: readonly FreePackScript[] = [
  {
    id: 'pack-squeeze-momentum',
    riskNote: 'indicator',
    name: 'Squeeze Momentum Indicator [LazyBear]',
    source: squeezeMomentumSource,
    // Shipped input defaults: BB Length 20, BB MultFactor 2.0,
    // KC Length 20, KC MultFactor 1.5. The original states no
    // symbol or timeframe recommendation.
    recommendation: {
      parameters: 'BB Length 20 · BB MultFactor 2.0 · KC Length 20 · KC MultFactor 1.5',
    },
  },
  {
    id: 'pack-ut-bot-alerts',
    riskNote: 'signal-indicator',
    name: 'UT Bot Alerts [QuantNomad]',
    source: utBotAlertsSource,
    // Shipped input defaults: Key Value 1, ATR Period 10 (Heikin
    // Ashi signals default off). No symbol/timeframe statement in
    // the original.
    recommendation: {
      parameters: 'Key Value 1 · ATR Period 10',
    },
  },
  {
    id: 'pack-msb-order-block',
    riskNote: 'signal-indicator',
    name: 'Market Structure Break & Order Block [EmreKb]',
    source: msbOrderBlockSource,
    // Shipped input defaults: ZigZag Length 9, Fib Factor 0.33.
    // No symbol/timeframe statement in the original.
    recommendation: {
      parameters: 'ZigZag Length 9 · Fib Factor 0.33',
    },
  },
  {
    id: 'pack-sr-channels',
    riskNote: 'signal-indicator',
    name: 'Support Resistance Channels [LonesomeTheBlue]',
    source: supportResistanceChannelsSource,
    // Shipped input defaults: Pivot Period 10, Maximum Channel
    // Width 5%, Maximum Number of S/R 6, Loopback Period 290.
    // No symbol/timeframe statement in the original.
    recommendation: {
      parameters: 'Pivot Period 10 · Max Channel Width 5% · Max S/R 6 · Loopback 290',
    },
  },
  {
    id: 'pack-high-volume-boxes',
    riskNote: 'indicator',
    name: 'Support and Resistance (High Volume Boxes) [ChartPrime]',
    source: highVolumeBoxesSource,
    // Shipped input defaults: Lookback Period 20, Delta Volume
    // Filter Length 2, Adjust Box Width 1. No symbol/timeframe
    // statement in the original.
    recommendation: {
      parameters: 'Lookback Period 20 · Delta Volume Filter Length 2 · Box Width 1',
    },
  },
  {
    id: 'pack-volume-profile-fixed-range',
    riskNote: 'indicator',
    name: 'Volume Profile / Fixed Range [LonesomeTheBlue]',
    source: volumeProfileFixedRangeSource,
    // Shipped input defaults: Number of Bars 150, Row Size 24,
    // Value Area Volume 70%. No symbol/timeframe statement in the
    // original.
    recommendation: {
      parameters: 'Number of Bars 150 · Row Size 24 · Value Area 70%',
    },
  },
  {
    id: 'pack-adx-di',
    riskNote: 'indicator',
    name: 'ADX and DI [BeikabuOyaji]',
    source: adxAndDiSource,
    // Shipped input defaults (the v4 inputs carry no titles):
    // length 14, threshold 20. No symbol/timeframe statement in
    // the original.
    recommendation: {
      parameters: 'Length 14 · Threshold 20',
    },
  },
  {
    id: 'pack-alphatrend',
    riskNote: 'signal-indicator',
    name: 'AlphaTrend [KivancOzbilgic]',
    source: alphaTrendSource,
    // Shipped input defaults: Multiplier 1, Common Period 14. The
    // declaration's timeframe='' means "chart timeframe", a
    // default, not a recommendation.
    recommendation: {
      parameters: 'Multiplier 1 · Common Period 14',
    },
  },
  {
    id: 'pack-supertrend',
    riskNote: 'signal-indicator',
    name: 'SuperTrend [KivancOzbilgic]',
    source: supertrendSource,
    // Shipped input defaults: ATR Period 10, ATR Multiplier 3.0.
    // The declaration's resolution="" means "chart timeframe", a
    // default, not a recommendation.
    recommendation: {
      parameters: 'ATR Period 10 · ATR Multiplier 3.0',
    },
  },
  {
    id: 'pack-pivot-point-supertrend',
    riskNote: 'signal-indicator',
    name: 'Pivot Point SuperTrend [LonesomeTheBlue]',
    source: pivotPointSupertrendSource,
    // Shipped input defaults: Pivot Point Period 2, ATR Factor 3,
    // ATR Period 10. No symbol/timeframe statement in the original.
    recommendation: {
      parameters: 'Pivot Point Period 2 · ATR Factor 3 · ATR Period 10',
    },
  },
  {
    id: 'pack-pivot-point-supertrend-strategy',
    riskNote: 'no-hard-risk',
    name: '[Order] Pivot Point SuperTrend strategy [LonesomeTheBlue]',
    source: pivotPointSupertrendStrategySource,
    // The strategy twin of the Pivot Point SuperTrend indicator
    // above: same construction and shipped input defaults (Pivot
    // Point Period 2, ATR Factor 3, ATR Period 10), declared as a
    // strategy() that enters on the trend flips. No
    // symbol/timeframe statement in the original.
    recommendation: {
      parameters: 'Pivot Point Period 2 · ATR Factor 3 · ATR Period 10',
    },
  },
  {
    id: 'pack-pivot-point-supertrend-strategy-house-risk',
    riskNote: 'house-risk',
    name: 'Pivot Point SuperTrend Strategy — House Risk Edition',
    source: pivotPointSupertrendStrategyHouseRiskSource,
    // DaChart's own edition of the author's strategy above: same
    // construction and entry flips, with the house risk geometry
    // (fill-anchored Hann-ATR stop and 1.25x target, trailing stop,
    // 1% risk sizing) the author's version does not have.
    recommendation: {
      parameters:
        'Pivot Point Period 2 · ATR Factor 3 · ATR Period 10 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Trailing Stop · Risk 1% per Trade',
    },
  },
  {
    id: 'pack-macd-zero-cross-state',
    riskNote: 'example-risk',
    name: 'MACD Zero-Cross State',
    source: macdZeroCrossStateSource,
    // Programme reading; shipped defaults per the file's inputs and
    // strategies/REPORT.md (signal defaults + the shared house exit
    // geometry). The report records no symbol/timeframe
    // recommendation for the pack.
    recommendation: {
      parameters: 'Fast 12 · Slow 26 · SlTp ATR Stop 2.0×ATR(14) · Target 1.25×Stop',
    },
  },
  {
    id: 'pack-macd-zero-cross-state-house-risk',
    riskNote: 'house-risk',
    name: 'MACD Zero-Cross State — House Risk Edition',
    source: macdZeroCrossStateHouseRiskSource,
    // DaChart's own edition of the programme reading above: same
    // entries, house risk geometry (fill-anchored stop/target,
    // trailing stop, 1% risk sizing) instead of the example exits.
    recommendation: {
      parameters:
        'Fast 12 · Slow 26 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Trailing Stop · Risk 1% per Trade',
    },
  },
  {
    id: 'pack-candlestick-trend-confirmed',
    riskNote: 'example-risk',
    name: 'Candlestick Trend Confirmed',
    source: candlestickTrendConfirmedSource,
    // Programme reading; shipped defaults per the file's inputs and
    // header (Hull confirmation length 20, MACD 12/26/9) plus the
    // shared house exit geometry (strategies/REPORT.md). No
    // symbol/timeframe recommendation recorded.
    recommendation: {
      parameters:
        'Hull Confirmation 20 · MACD 12/26/9 · SlTp ATR Stop 2.0×ATR(14) · Target 1.25×Stop',
    },
  },
  {
    id: 'pack-candlestick-trend-confirmed-house-risk',
    riskNote: 'house-risk',
    name: 'Candlestick Trend Confirmed — House Risk Edition',
    source: candlestickTrendConfirmedHouseRiskSource,
    // DaChart's own edition of the programme reading above: same
    // entries, house risk geometry (fill-anchored stop/target,
    // trailing stop, 1% risk sizing) instead of the example exits.
    recommendation: {
      parameters:
        'Hull Confirmation 20 · MACD 12/26/9 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Trailing Stop · Risk 1% per Trade',
    },
  },
  {
    id: 'pack-pivot-filtered-break',
    riskNote: 'example-risk',
    name: 'Pivot Filtered Break',
    source: cmPivotFilteredBreakSource,
    // Programme reading; shipped defaults per the file's inputs and
    // header (mode "break", monthly pivots — the tested defaults
    // point in strategies/REPORT.md) plus the shared house exit
    // geometry. No symbol/timeframe recommendation recorded.
    recommendation: {
      parameters: 'Mode Break · Monthly Pivots · SlTp ATR Stop 2.0×ATR(14) · Target 1.25×Stop',
    },
  },
  {
    id: 'pack-pivot-filtered-break-house-risk',
    riskNote: 'house-risk',
    name: 'Pivot Filtered Break — House Risk Edition',
    source: pivotFilteredBreakHouseRiskSource,
    // DaChart's own edition of the programme reading above: same
    // entries, house risk geometry (fill-anchored stop/target,
    // trailing stop, 1% risk sizing) instead of the example exits.
    recommendation: {
      parameters:
        'Mode Break · Monthly Pivots · House Stop 2.0×ATR(14) · Target 1.25×Stop · Trailing Stop · Risk 1% per Trade',
    },
  },
  {
    id: 'pack-hull-suite-state',
    riskNote: 'example-risk',
    name: 'Hull Suite State',
    source: hullSuiteStateSource,
    // Programme reading; shipped defaults per the file's inputs and
    // strategies/REPORT.md (vendor defaults HMA, length 55) plus
    // the shared house exit geometry. No symbol/timeframe
    // recommendation recorded.
    recommendation: {
      parameters: 'Mode HMA · Length 55 · SlTp ATR Stop 2.0×ATR(14) · Target 1.25×Stop',
    },
  },
  {
    id: 'pack-hull-suite-state-house-risk',
    riskNote: 'house-risk',
    name: 'Hull Suite State — House Risk Edition',
    source: hullSuiteStateHouseRiskSource,
    // DaChart's own edition of the programme reading above: same
    // entries, house risk geometry (fill-anchored stop/target,
    // trailing stop, 1% risk sizing) instead of the example exits.
    recommendation: {
      parameters:
        'Mode HMA · Length 55 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Trailing Stop · Risk 1% per Trade',
    },
  },
  {
    id: 'pack-parabolic-sar-state',
    riskNote: 'example-risk',
    name: 'Parabolic SAR State',
    source: parabolicSarStateSource,
    // Programme reading; shipped defaults per the file's inputs and
    // header (vendor SAR defaults 0.02 / 0.02 / 0.20) plus the
    // shared house exit geometry (strategies/REPORT.md). No
    // symbol/timeframe recommendation recorded.
    recommendation: {
      parameters:
        'SAR Start 0.02 · Increment 0.02 · Max 0.20 · SlTp ATR Stop 2.0×ATR(14) · Target 1.25×Stop',
    },
  },
  {
    id: 'pack-parabolic-sar-state-house-risk',
    riskNote: 'house-risk',
    name: 'Parabolic SAR State — House Risk Edition',
    source: parabolicSarStateHouseRiskSource,
    // DaChart's own edition of the programme reading above: same
    // entries, house risk geometry (fill-anchored stop/target,
    // trailing stop, 1% risk sizing) instead of the example exits.
    recommendation: {
      parameters:
        'SAR Start 0.02 · Increment 0.02 · Max 0.20 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Trailing Stop · Risk 1% per Trade',
    },
  },
  {
    id: 'pack-ajma-state-house-risk',
    riskNote: 'house-risk',
    name: 'AJMA State — House Risk Edition',
    source: ajmaStateHouseRiskSource,
    // Programme near-miss edition (research job 335, filed Tier 2):
    // state-follow on the contSwitch latch of Loxx's ATR-Adaptive
    // JMA at the author's defaults, with the house risk geometry
    // (fill-anchored stop/target, trailing stop, risk sizing). The
    // file's header carries the evidence and its reservations
    // (short-led, MA-state cluster). No symbol/timeframe
    // recommendation recorded.
    recommendation: {
      parameters: 'Period 14 · Jurik Phase 0 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Risk 1.0%',
    },
  },
  {
    id: 'pack-coral-state-house-risk',
    riskNote: 'house-risk',
    name: 'Coral Trend State — House Risk Edition',
    source: coralStateHouseRiskSource,
    // Programme near-miss edition (research job 346, filed Tier 2):
    // slope-sign state-follow on LazyBear's Coral Trend line at the
    // author's defaults, with the house risk geometry. The file's
    // header carries the evidence and its reservations (short-led,
    // MA-state cluster). No symbol/timeframe recommendation
    // recorded.
    recommendation: {
      parameters:
        'Smoothing Period 21 · Constant D 0.4 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Risk 1.0%',
    },
  },
  {
    id: 'pack-cdf-follow-house-risk',
    riskNote: 'house-risk',
    name: 'CDF Follow — House Risk Edition',
    source: cdfFollowHouseRiskSource,
    // Programme near-miss edition (research job 348, filed Tier 2):
    // zone state-follow on Kocurekc's t-CDF series at the author's
    // defaults, with the house risk geometry. The file's header
    // carries the evidence and its reservations (short-led,
    // MA-state cluster). No symbol/timeframe recommendation
    // recorded.
    recommendation: {
      parameters:
        'Look Back 5 · Sample 5/88 · Range 0.20 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Risk 1.0%',
    },
  },
  {
    id: 'pack-wvf-up-follow-house-risk',
    riskNote: 'house-risk',
    name: 'VIX Fix Up-Follow (Short) — House Risk Edition',
    source: wvfUpFollowHouseRiskSource,
    // Programme near-miss edition (research job 345, filed Tier 2):
    // short-only follow of Capissimo's Williams VIX Fix UP-leg
    // capitulation signals (variant 1) at the author's defaults,
    // with the house risk geometry. The file's header carries the
    // evidence and its reservations (short-only counter-author
    // reading, most recent year negative). No symbol/timeframe
    // recommendation recorded.
    recommendation: {
      parameters:
        'Period 22 · Bands 20 · Mult 2.0 · Percentile 0.85 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Risk 1.0%',
    },
  },
  {
    id: 'pack-blackman-state-house-risk',
    riskNote: 'house-risk',
    name: 'Blackman Filter State — House Risk Edition',
    source: blackmanStateHouseRiskSource,
    // Programme near-miss edition (research job 340, filed Tier 2),
    // added 2027-01-02 after Simon's licence ruling of the same day
    // (no licence marker on a TradingView open-source publication
    // means MPL-2.0 by default): state-follow on the anonymous
    // author's Blackman-window FIR line at the vendor default
    // length, with the house risk geometry. The file's header
    // carries the evidence and its reservations (our translation of
    // a display-only series, 2025-led years, crowded MA family). No
    // symbol/timeframe recommendation recorded.
    recommendation: {
      parameters: 'Length 100 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Risk 1.0%',
    },
  },
  {
    id: 'pack-asc-state-lag3-house-risk',
    riskNote: 'house-risk',
    name: 'Slow Candlestick RSI State (Lag 3) — House Risk Edition',
    source: ascStateLag3HouseRiskSource,
    // Programme near-miss edition (research job 334, filed Tier 2),
    // added 2027-01-02 on Simon's explicit decision, with the
    // degenerate-construction caveat carried in the file's header
    // and the seed description: the study's two RSI curves are one
    // and the same series, so the filed lead reading is a lag-3
    // self-comparison, not a two-curve cross. Licence MPL-2.0 by
    // the TradingView default for header-less publications (Simon's
    // ruling, 2027-01-02). No symbol/timeframe recommendation
    // recorded.
    recommendation: {
      parameters:
        'Smoothing 6 · RSI Length 14 · Lag 3 · House Stop 2.0×ATR(14) · Target 1.25×Stop · Risk 1.0%',
    },
  },
  {
    id: 'pack-alac-break2-house-risk',
    riskNote: 'house-risk',
    name: 'ALAC Break 2 — House Risk Edition',
    source: alacBreak2HouseRiskSource,
    // Programme near-miss edition (research job 338, filed Tier 2),
    // added 2027-01-02 after Simon's licence ruling of the same
    // day: close-break follow of the x1.5 averaged band of the
    // Auto-Length Adaptive Channels, SMMA reading only, with the
    // imported ma_ library's two used functions inlined (the
    // library is itself a TradingView open-source publication,
    // MPL-2.0). The file's header carries the evidence and its
    // reservations (auto-length leg carries nothing measurable,
    // short tilt). No symbol/timeframe recommendation recorded.
    recommendation: {
      parameters:
        'Auto Length · Mult 1.0 · Step 1.5 · SMMA · House Stop 2.0×ATR(14) · Target 1.25×Stop · Risk 1.0%',
    },
  },
]
