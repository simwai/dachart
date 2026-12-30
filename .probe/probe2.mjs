// Probe 2: supplied-data causality edges.
import { Session } from "openpinescript"

const H = 3_600_000
const START = Date.UTC(2026, 0, 5, 0, 0, 0)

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

function run(source, { chart, supply } = {}) {
  const s = new Session()
  s.setChart({ symbol: "BTCUSDT", timeframe: "60" })
  if (supply) supply(s)
  const compiled = s.compile(source)
  if (compiled.errors.length > 0) {
    return { compileErrors: compiled.errors.map((e) => e.message) }
  }
  const result = s.runHistory(chart)
  const series = {}
  for (const ser of result.series) {
    series[ser.title] = ser.data.map((p) => (p === null ? null : (p.value ?? null)))
  }
  return { series, warnings: result.warnings, errors: result.errors.map((e) => e.message) }
}

// P9: chart ends mid-day-1; the supplied day-1 bar carries a poison close
// (9999). If supplied data were read without a completion rule, 9999 would
// appear from bar 24 on.
const p9 = run(
  `//@version=5
indicator("p9")
v = request.security("NASDAQ:AAPL", "D", close)
plot(v, "sec")`,
  {
    chart: hourly(30),
    supply: (s) =>
      s.provideData("NASDAQ:AAPL", "D", [
        { time: START, open: 1000, high: 1001, low: 999, close: 1000, volume: 1 },
        { time: START + 24 * H, open: 1001, high: 10000, low: 1000, close: 9999, volume: 1 },
      ]),
  },
)
console.log("P9 forming supplied bar leak check:", JSON.stringify(p9.series.sec))
console.log("P9 warnings:", JSON.stringify(p9.warnings))

// P10: plain request.security at a LOWER timeframe than the chart, supplied.
const fifteen = []
for (let i = 0; i < 48 * 4; i++) {
  fifteen.push({
    time: START + i * 900_000,
    open: 200 + i,
    high: 201 + i,
    low: 199 + i,
    close: 200 + i,
    volume: 5,
  })
}
const p10 = run(
  `//@version=5
indicator("p10")
v = request.security(syminfo.tickerid, "15", close)
plot(v, "sec")`,
  { chart: hourly(48), supply: (s) => s.provideData("BTCUSDT", "15", fifteen) },
)
console.log("P10 LTF security supplied, first 8:", JSON.stringify(p10.series.sec.slice(0, 8)))
console.log("P10 warnings:", JSON.stringify(p10.warnings))

// P10b: same, no supply
const p10b = run(
  `//@version=5
indicator("p10b")
v = request.security(syminfo.tickerid, "15", close)
plot(v, "sec")`,
  { chart: hourly(48) },
)
console.log(
  "P10b LTF security no supply, distinct values:",
  JSON.stringify([...new Set(p10b.series.sec)]),
)
console.log("P10b warnings:", JSON.stringify(p10b.warnings))

// P11: other symbol at the CHART timeframe, supplied under the requested spelling
const aaplHourly = hourly(48, 500)
const p11 = run(
  `//@version=5
indicator("p11")
v = request.security("NASDAQ:AAPL", "60", close)
plot(v, "sec")`,
  { chart: hourly(48), supply: (s) => s.provideData("NASDAQ:AAPL", "60", aaplHourly) },
)
console.log("P11 same-tf other symbol, first 4:", JSON.stringify(p11.series.sec.slice(0, 4)))
console.log("P11 warnings:", JSON.stringify(p11.warnings))
