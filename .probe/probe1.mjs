// Engine probes for the Pine parity phase-1 build. Run from the
// pineparity worktree so "openpinescript" resolves to the app's copy.
import { Session } from "openpinescript"

const H = 3_600_000
const START = Date.UTC(2026, 0, 5, 0, 0, 0) // Monday 2026-01-05 00:00 UTC

function hourly(n, base = 100) {
  return Array.from({ length: n }, (_, i) => ({
    time: START + i * H,
    open: base + i,
    high: base + i + 1,
    low: base + i - 1,
    close: base + i,
    volume: 10,
  }))
}

function daily(n, base = 1000) {
  return Array.from({ length: n }, (_, i) => ({
    time: START + i * 24 * H,
    open: base + i,
    high: base + i + 1,
    low: base + i - 1,
    close: base + i,
    volume: 100,
  }))
}

function run(source, { chart = hourly(48), symbol = "BTCUSDT", tf = "60", supply } = {}) {
  const s = new Session()
  s.setChart({ symbol, timeframe: tf })
  if (supply) supply(s)
  const compiled = s.compile(source)
  if (compiled.errors.length > 0) {
    return { compileErrors: compiled.errors.map((e) => `${e.phase}/${e.severity}: ${e.message}`) }
  }
  const result = s.runHistory(chart)
  const series = {}
  for (const ser of result.series) {
    series[ser.title] = ser.data.map((p) => (p === null ? null : (p.value ?? null)))
  }
  return {
    series,
    warnings: result.warnings,
    errors: result.errors.map((e) => `${e.phase}/${e.severity}: ${e.message}`),
    trades: result.trades,
  }
}

const show = (label, out) => console.log(`\n### ${label}\n${JSON.stringify(out, null, 1)}`)

// P1: other-symbol security, no data supplied
show(
  "P1 other symbol, no supply",
  run(
    `//@version=5
indicator("p1")
v = request.security("NASDAQ:AAPL", "D", close)
plot(v, "sec")`,
  ),
)

// P2: other-symbol security, daily candles supplied
show(
  "P2 other symbol, daily supplied",
  run(
    `//@version=5
indicator("p2")
v = request.security("NASDAQ:AAPL", "D", close)
plot(v, "sec")`,
    { supply: (s) => s.provideData("NASDAQ:AAPL", "D", daily(4)) },
  ),
)

// P2b: same but symbol supplied under a DIFFERENT spelling than requested
show(
  "P2b supply spelling mismatch (bare AAPL)",
  run(
    `//@version=5
indicator("p2b")
v = request.security("NASDAQ:AAPL", "D", close)
plot(v, "sec")`,
    { supply: (s) => s.provideData("AAPL", "D", daily(4)) },
  ),
)

// P3: security_lower_tf on the chart symbol, no supply, then with 15m supply
const ltfSource = `//@version=5
indicator("p3")
arr = request.security_lower_tf(syminfo.tickerid, "15", close)
plot(array.size(arr) > 0 ? array.get(arr, 0) : na, "ltf0")
plot(array.size(arr), "ltfN")`
show("P3 lower_tf no supply", run(ltfSource))
const fifteenMin = []
for (let d = 0; d < 2; d++) {
  for (let q = 0; q < 96; q++) {
    const i = d * 96 + q
    fifteenMin.push({
      time: START + i * 900_000,
      open: 200 + i,
      high: 201 + i,
      low: 199 + i,
      close: 200 + i,
      volume: 5,
    })
  }
}
show(
  "P3b lower_tf with 15m supply (BTCUSDT spelling)",
  run(ltfSource, { supply: (s) => s.provideData("BTCUSDT", "15", fifteenMin) }),
)

// P4: request.financial — where does it fail?
show(
  "P4 financial",
  run(
    `//@version=5
indicator("p4")
rev = request.financial(syminfo.tickerid, "TOTAL_REVENUE", "FQ")
plot(rev, "rev")`,
  ),
)

// P5: dividends with ignore_invalid_symbol=true — throw or na?
show(
  "P5 dividends ignore_invalid_symbol",
  run(
    `//@version=5
indicator("p5")
d = request.dividends(syminfo.tickerid, "dividends_gross", barmerge.gaps_off, barmerge.lookahead_off, true)
plot(d, "div")`,
  ),
)

// P6: currency_rate — strategy in EUR on a USD symbol, no rate vs rate supplied
const fxSource = `//@version=5
strategy("p6", currency = currency.EUR, initial_capital = 10000, default_qty_type = strategy.percent_of_equity, default_qty_value = 100)
if bar_index == 0
    strategy.entry("L", strategy.long)
plot(strategy.position_size, "pos")`
show("P6 fx no rate", run(fxSource, { chart: hourly(10) }))
show(
  "P6b fx with rate",
  run(fxSource, {
    chart: hourly(10),
    supply: (s) =>
      s.provideCurrencyRate("USD", "EUR", [{ time: START - 24 * H, value: 0.5 }]),
  }),
)

// P7: magnifier flags + same-bar SL/TP race, with and without LTF supply
const magSource = `//@version=5
strategy("p7", use_bar_magnifier = true, fill_orders_on_standard_ohlc = true)
if bar_index == 0
    strategy.entry("L", strategy.long)
    strategy.exit("X", "L", stop = 95.0, limit = 105.0)
plot(strategy.position_size, "pos")`
const raceChart = [
  { time: START, open: 100, high: 101, low: 99, close: 100, volume: 10 },
  { time: START + H, open: 100, high: 110, low: 90, close: 100, volume: 10 },
  { time: START + 2 * H, open: 100, high: 101, low: 99, close: 100, volume: 10 },
]
show("P7 magnifier race, no LTF supply", run(magSource, { chart: raceChart }))
show(
  "P7b magnifier race, 1m supply present (does the broker use it?)",
  run(magSource, {
    chart: raceChart,
    supply: (s) => {
      const mins = []
      // Bar 1 dips to the stop (95) FIRST, then rallies to the limit (105):
      // a magnifier reading exits at the stop; the 4-point path (open nearer
      // the high) walks high first and exits at the limit.
      for (let m = 0; m < 60; m++) {
        const price = m < 30 ? 100 - (m / 30) * 5 : 95 + ((m - 29) / 30) * 10
        mins.push({
          time: START + H + m * 60_000,
          open: price,
          high: price + 0.1,
          low: price - 0.1,
          close: price,
          volume: 1,
        })
      }
      s.provideData("BTCUSDT", "1", mins)
    },
  }),
)

// P8: max_bars_back deep offset (SPEC probe 1 restated through Session)
show(
  "P8 deep offset",
  run(
    `//@version=5
indicator("p8")
float x = close
max_bars_back(x, 500)
plot(x[550], "deep")`,
    { chart: hourly(600) },
  ),
)
