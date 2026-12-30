// Probe 3: currency conversion value pin + drawing sawtooth count.
import { Session } from "openpinescript"

const H = 3_600_000
const START = Date.UTC(2026, 0, 5, 0, 0, 0)

function hourly(n) {
  return Array.from({ length: n }, (_, i) => ({
    time: START + i * H,
    open: 100 + i,
    high: 101,
    low: 99,
    close: 100 + i,
    volume: 10,
  }))
}

const src = (currency) => `//@version=5
strategy("fx", currency = ${currency}, initial_capital = 10000, default_qty_type = strategy.fixed, default_qty_value = 10)
if bar_index == 0
    strategy.entry("L", strategy.long)
if bar_index == 2
    strategy.close("L")
`

function run(source, supply) {
  const s = new Session()
  s.setChart({ symbol: "BTCUSDT", timeframe: "60" })
  if (supply) supply(s)
  const c = s.compile(source)
  if (c.errors.length) return { compileErrors: c.errors.map((e) => e.message) }
  const r = s.runHistory(hourly(6))
  return {
    netProfit: r.summary?.netProfit,
    trades: r.trades.map((t) => ({ entry: t.entryPrice, exit: t.exitPrice, pnl: t.pnl })),
    warnings: r.warnings,
  }
}

console.log("USD (no conversion):", JSON.stringify(run(src("currency.USD"))))
console.log(
  "EUR with rate 0.5:",
  JSON.stringify(
    run(src("currency.EUR"), (s) =>
      s.provideCurrencyRate("USD", "EUR", [{ time: START - 24 * H, value: 0.5 }]),
    ),
  ),
)

// Drawing sawtooth: 60 labels at default cap on the last bar.
const s2 = new Session()
s2.setChart({ symbol: "BTCUSDT", timeframe: "60" })
const drawSrc = `//@version=5
indicator("draw")
if bar_index == 9
    for i = 1 to 60
        label.new(bar_index, close, str.tostring(i))
plot(close, "c")`
const c2 = s2.compile(drawSrc)
const r2 = s2.runHistory(hourly(10))
console.log("drawings after 60 label.new at cap 50:", r2.drawings.length, "errors:", c2.errors.length)
