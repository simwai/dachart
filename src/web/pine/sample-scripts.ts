// Loading a sample fills the editor draft only; it persists when the
// user saves it.

export interface SampleScript {
  readonly id: string
  readonly name: string
  readonly source: string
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
