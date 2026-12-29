// Loading a sample fills the editor draft only; it persists when the
// user saves it.

import adxAndDiSource from "./free-pack/adx-and-di-beikabuoyaji.pine?raw"
import alphaTrendSource from "./free-pack/alphatrend-kivancozbilgic.pine?raw"
import candlestickTrendConfirmedSource from "./free-pack/candlestick-trend-confirmed.pine?raw"
import cmPivotFilteredBreakSource from "./free-pack/cm-pivot-filtered-break.pine?raw"
import cmUltimateMaMtfV4Source from "./free-pack/cm-ultimate-ma-mtf-v4-chrismoody.pine?raw"
import highVolumeBoxesSource from "./free-pack/high-volume-boxes-chartprime.pine?raw"
import hullSuiteStateSource from "./free-pack/hull-suite-state.pine?raw"
import macdCustomSource from "./free-pack/macd-custom-chrismoody.pine?raw"
import macdZeroCrossStateSource from "./free-pack/macd-zero-cross-state.pine?raw"
import msbOrderBlockSource from "./free-pack/msb-order-block-emrekb.pine?raw"
import parabolicSarStateSource from "./free-pack/parabolic-sar-state.pine?raw"
import pivotPointSupertrendSource from "./free-pack/pivot-point-supertrend-ltb.pine?raw"
import squeezeMomentumSource from "./free-pack/squeeze-momentum-lazybear.pine?raw"
import supertrendSource from "./free-pack/supertrend-kivancozbilgic.pine?raw"
import supportResistanceChannelsSource from "./free-pack/support-resistance-channels-ltb.pine?raw"
import utBotAlertsSource from "./free-pack/ut-bot-alerts-quantnomad.pine?raw"
import volumeProfileFixedRangeSource from "./free-pack/volume-profile-fixed-range-ltb.pine?raw"

export interface SampleScript {
  readonly id: string
  readonly name: string
  readonly source: string
}

/**
 * Usage metadata shown under a free-pack entry in the picker. Every
 * field is a fact of the shipped file or of the programme record
 * cited in the comment above the entry: symbols and timeframes stay
 * unset unless the original itself states them, because an invented
 * recommendation would read as advice the author never gave.
 * Parameters are the defaults the file ships with, never a tuned
 * set, and no field carries a performance or quality claim.
 */
export interface PackRecommendation {
  readonly symbols?: string
  readonly timeframes?: string
  readonly parameters?: string
}

export interface FreePackScript extends SampleScript {
  readonly recommendation: PackRecommendation
}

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
  id: "ema-50-200-strategy",
  name: "Example — EMA 50/200 Strategy",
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

export const SAMPLE_SCRIPTS: readonly SampleScript[] = [
  {
    id: "ema-rsi",
    name: "Sample — EMA + RSI",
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
  {
    id: "ema-cross-strategy",
    name: "Sample — EMA Cross Strategy",
    source: `//@version=5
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
  },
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
    id: "pack-squeeze-momentum",
    name: "Squeeze Momentum Indicator [LazyBear]",
    source: squeezeMomentumSource,
    // Shipped input defaults: BB Length 20, BB MultFactor 2.0,
    // KC Length 20, KC MultFactor 1.5. The original states no
    // symbol or timeframe recommendation.
    recommendation: {
      parameters: "BB Length 20 · BB MultFactor 2.0 · KC Length 20 · KC MultFactor 1.5",
    },
  },
  {
    id: "pack-ut-bot-alerts",
    name: "UT Bot Alerts [QuantNomad]",
    source: utBotAlertsSource,
    // Shipped input defaults: Key Value 1, ATR Period 10 (Heikin
    // Ashi signals default off). No symbol/timeframe statement in
    // the original.
    recommendation: {
      parameters: "Key Value 1 · ATR Period 10",
    },
  },
  {
    id: "pack-msb-order-block",
    name: "Market Structure Break & Order Block [EmreKb]",
    source: msbOrderBlockSource,
    // Shipped input defaults: ZigZag Length 9, Fib Factor 0.33.
    // No symbol/timeframe statement in the original.
    recommendation: {
      parameters: "ZigZag Length 9 · Fib Factor 0.33",
    },
  },
  {
    id: "pack-sr-channels",
    name: "Support Resistance Channels [LonesomeTheBlue]",
    source: supportResistanceChannelsSource,
    // Shipped input defaults: Pivot Period 10, Maximum Channel
    // Width 5%, Maximum Number of S/R 6, Loopback Period 290.
    // No symbol/timeframe statement in the original.
    recommendation: {
      parameters: "Pivot Period 10 · Max Channel Width 5% · Max S/R 6 · Loopback 290",
    },
  },
  {
    id: "pack-high-volume-boxes",
    name: "Support and Resistance (High Volume Boxes) [ChartPrime]",
    source: highVolumeBoxesSource,
    // Shipped input defaults: Lookback Period 20, Delta Volume
    // Filter Length 2, Adjust Box Width 1. No symbol/timeframe
    // statement in the original.
    recommendation: {
      parameters: "Lookback Period 20 · Delta Volume Filter Length 2 · Box Width 1",
    },
  },
  {
    id: "pack-volume-profile-fixed-range",
    name: "Volume Profile / Fixed Range [LonesomeTheBlue]",
    source: volumeProfileFixedRangeSource,
    // Shipped input defaults: Number of Bars 150, Row Size 24,
    // Value Area Volume 70%. No symbol/timeframe statement in the
    // original.
    recommendation: {
      parameters: "Number of Bars 150 · Row Size 24 · Value Area 70%",
    },
  },
  {
    id: "pack-macd-custom-mtf",
    name: "MacD Custom Indicator — Multiple Time Frame [ChrisMoody]",
    source: macdCustomSource,
    // Shipped input defaults: fast 12, slow 26, signal 9; the
    // custom-timeframe input defaults to "60" behind the "Use
    // Current Chart Resolution?" default (on). That default is a
    // parameter of the file, not a timeframe recommendation, so it
    // is listed here and timeframes stays unset.
    recommendation: {
      parameters: "Fast Length 12 · Slow Length 26 · Signal Length 9 · Custom Timeframe 60",
    },
  },
  {
    id: "pack-adx-di",
    name: "ADX and DI [BeikabuOyaji]",
    source: adxAndDiSource,
    // Shipped input defaults (the v4 inputs carry no titles):
    // length 14, threshold 20. No symbol/timeframe statement in
    // the original.
    recommendation: {
      parameters: "Length 14 · Threshold 20",
    },
  },
  {
    id: "pack-cm-ultimate-ma-mtf-v4",
    name: "CM_Ultimate_MA_MTF V4 [ChrisMoody]",
    source: cmUltimateMaMtfV4Source,
    // Shipped input defaults: Fast MA Length 20 (SMA), Slow MA
    // Length 50 (SMA); both MA timeframe inputs default to "" (the
    // chart timeframe), which is a default, not a recommendation.
    recommendation: {
      parameters: "Fast MA Length 20 (SMA) · Slow MA Length 50 (SMA)",
    },
  },
  {
    id: "pack-alphatrend",
    name: "AlphaTrend [KivancOzbilgic]",
    source: alphaTrendSource,
    // Shipped input defaults: Multiplier 1, Common Period 14. The
    // declaration's timeframe='' means "chart timeframe", a
    // default, not a recommendation.
    recommendation: {
      parameters: "Multiplier 1 · Common Period 14",
    },
  },
  {
    id: "pack-supertrend",
    name: "SuperTrend [KivancOzbilgic]",
    source: supertrendSource,
    // Shipped input defaults: ATR Period 10, ATR Multiplier 3.0.
    // The declaration's resolution="" means "chart timeframe", a
    // default, not a recommendation.
    recommendation: {
      parameters: "ATR Period 10 · ATR Multiplier 3.0",
    },
  },
  {
    id: "pack-pivot-point-supertrend",
    name: "Pivot Point SuperTrend [LonesomeTheBlue]",
    source: pivotPointSupertrendSource,
    // Shipped input defaults: Pivot Point Period 2, ATR Factor 3,
    // ATR Period 10. No symbol/timeframe statement in the original.
    recommendation: {
      parameters: "Pivot Point Period 2 · ATR Factor 3 · ATR Period 10",
    },
  },
  {
    id: "pack-macd-zero-cross-state",
    name: "MACD Zero-Cross State",
    source: macdZeroCrossStateSource,
    // Programme reading; shipped defaults per the file's inputs and
    // strategies/REPORT.md (signal defaults + the shared house exit
    // geometry). The report records no symbol/timeframe
    // recommendation for the pack.
    recommendation: {
      parameters:
        "Fast 12 · Slow 26 · Stop 2.1×ATR(14) · Target 1.3R · Trail 0.8/0.5R · Max Hold 89",
    },
  },
  {
    id: "pack-candlestick-trend-confirmed",
    name: "Candlestick Trend Confirmed",
    source: candlestickTrendConfirmedSource,
    // Programme reading; shipped defaults per the file's inputs and
    // header (Hull confirmation length 20, MACD 12/26/9) plus the
    // shared house exit geometry (strategies/REPORT.md). No
    // symbol/timeframe recommendation recorded.
    recommendation: {
      parameters:
        "Hull Confirmation 20 · MACD 12/26/9 · Stop 2.1×ATR(14) · Target 1.3R · Trail 0.8/0.5R · Max Hold 89",
    },
  },
  {
    id: "pack-pivot-filtered-break",
    name: "Pivot Filtered Break",
    source: cmPivotFilteredBreakSource,
    // Programme reading; shipped defaults per the file's inputs and
    // header (mode "break", monthly pivots — the tested defaults
    // point in strategies/REPORT.md) plus the shared house exit
    // geometry. No symbol/timeframe recommendation recorded.
    recommendation: {
      parameters:
        "Mode Break · Monthly Pivots · Stop 2.1×ATR(14) · Target 1.3R · Trail 0.8/0.5R · Max Hold 89",
    },
  },
  {
    id: "pack-hull-suite-state",
    name: "Hull Suite State",
    source: hullSuiteStateSource,
    // Programme reading; shipped defaults per the file's inputs and
    // strategies/REPORT.md (vendor defaults HMA, length 55) plus
    // the shared house exit geometry. No symbol/timeframe
    // recommendation recorded.
    recommendation: {
      parameters:
        "Mode HMA · Length 55 · Stop 2.1×ATR(14) · Target 1.3R · Trail 0.8/0.5R · Max Hold 89",
    },
  },
  {
    id: "pack-parabolic-sar-state",
    name: "Parabolic SAR State",
    source: parabolicSarStateSource,
    // Programme reading; shipped defaults per the file's inputs and
    // header (vendor SAR defaults 0.02 / 0.02 / 0.20) plus the
    // shared house exit geometry (strategies/REPORT.md). No
    // symbol/timeframe recommendation recorded.
    recommendation: {
      parameters:
        "SAR Start 0.02 · Increment 0.02 · Max 0.20 · Stop 2.1×ATR(14) · Target 1.3R · Trail 0.8/0.5R · Max Hold 89",
    },
  },
]
