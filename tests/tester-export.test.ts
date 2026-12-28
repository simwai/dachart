import { describe, expect, it } from "vitest"

import type { PineRunResult, PineTradeView } from "../src/shared/pine.js"
import type { StrategyMetrics } from "../src/shared/strategy-metrics.js"
import {
  buildTesterCsv,
  buildTesterPdf,
  buildTesterReportLines,
  testerDisclosureRows,
  testerExportFilename,
  type TesterExportContext,
} from "../src/web/pine/tester-export.js"

function trade(overrides: Partial<PineTradeView> = {}): PineTradeView {
  return {
    id: "t-1",
    direction: "long",
    entryTimeMs: Date.UTC(2026, 11, 1, 0, 0),
    entryPrice: 62_000,
    exitTimeMs: Date.UTC(2026, 11, 1, 8, 0),
    exitPrice: 63_000,
    qty: 0.05,
    pnl: 143.36,
    ...overrides,
  }
}

const RESULT: PineRunResult = {
  protocolVersion: 1,
  meta: { kind: "strategy", title: "ACE SR Break", overlay: true },
  inputs: [],
  series: [],
  fills: [],
  drawings: [],
  drawingsTotal: 0,
  drawingsCapped: false,
  tables: [],
  trades: [
    trade(),
    trade({
      id: "t-2",
      direction: "short",
      entryTimeMs: Date.UTC(2026, 11, 2, 0, 0),
      entryPrice: 61_000,
      exitTimeMs: Date.UTC(2026, 11, 2, 4, 0),
      exitPrice: 61_500,
      pnl: -50,
    }),
  ],
  openPosition: undefined,
  summary: undefined,
  equity: [
    { timeMs: Date.UTC(2026, 11, 1, 0, 0), equity: 10_000 },
    { timeMs: Date.UTC(2026, 11, 2, 4, 0), equity: 10_093.36 },
  ],
  errors: [],
  warnings: [],
  barsProcessed: 100,
  elapsedMs: 5,
}

const METRICS: StrategyMetrics = {
  netProfit: 93.36,
  netProfitPct: 0.93,
  grossProfit: 143.36,
  grossLoss: -50,
  profitFactor: 2.87,
  maxDrawdown: 50,
  maxDrawdownPct: 0.5,
  totalTrades: 2,
  percentProfitable: 50,
  winningTrades: 1,
  losingTrades: 1,
  avgTrade: 46.68,
  avgWinningTrade: 143.36,
  avgLosingTrade: -50,
  largestWinningTrade: 143.36,
  largestLosingTrade: -50,
  avgBarsInTrade: 1.5,
  sharpeRatio: undefined,
  sortinoRatio: undefined,
  ratiosAnnualised: false,
  buyAndHoldReturnPct: undefined,
}

const CONTEXT: TesterExportContext = {
  strategyName: "ACE SR Break",
  symbolId: "BTCUSDT",
  source: "bybit",
  timeframe: "4h",
  exportedAt: new Date(Date.UTC(2026, 11, 28, 7, 5)),
  fundingByTrade: [12.5, -3.25],
  fundingTotal: 9.25,
}

describe("buildTesterCsv", () => {
  const csv = buildTesterCsv(RESULT, METRICS, CONTEXT)
  const lines = csv.split("\n")

  it("heads the file with the run's identity and the headline metrics", () => {
    expect(lines[0]).toBe("DaChart Strategy Tester export")
    expect(lines).toContain("Strategy,ACE SR Break")
    expect(lines).toContain("Symbol,BTCUSDT")
    expect(lines).toContain("Timeframe,4h")
    expect(lines).toContain("Net profit,93.36 (0.93%)")
    expect(lines).toContain("Funding,9.25")
    expect(lines).toContain("Net profit incl. funding,102.61")
    expect(lines).toContain("Total closed trades,2")
  })

  it("writes the trade columns in the fixed order, R empty, funding last", () => {
    const header = lines.find((line) => line.startsWith("Entry time (UTC)"))
    expect(header).toBe(
      "Entry time (UTC),Exit time (UTC),Side,Entry price,Exit price,Qty,R,PnL,Funding",
    )
    const firstTrade = lines.find((line) => line.startsWith("2026-12-01 00:00"))
    expect(firstTrade).toBe(
      '2026-12-01 00:00,2026-12-01 08:00,Long,"62,000.00","63,000.00",0.0500,,143.36,12.50',
    )
  })

  it("carries every disclosure block, with not supplied where the tester has no data", () => {
    expect(lines).toContain("Origin,Timeframe,4h")
    expect(lines).toContain("Outliers,Avg R ex top 5,not supplied")
    expect(lines).toContain("Outliers,Median R,not supplied")
    // Holds are 2 and 1 bars on a 4h timeframe: the median is real.
    expect(lines).toContain("Cost fragility,Median hold (bars),1.50")
    expect(lines).toContain("Cost fragility,Net avg R @2x costs,not supplied")
    expect(lines).toContain(
      "Gate variants,Note,No walk-forward gate variants were supplied with this result.",
    )
    expect(lines).toContain("Gate variants,Ungated,not supplied")
    expect(lines).toContain("Gate variants,Both gates,not supplied")
  })

  it("omits the funding column when the tester tracks no funding", () => {
    const plain = buildTesterCsv(RESULT, METRICS, { ...CONTEXT, fundingByTrade: undefined })
    const header = plain.split("\n").find((line) => line.startsWith("Entry time (UTC)"))
    expect(header).toBe("Entry time (UTC),Exit time (UTC),Side,Entry price,Exit price,Qty,R,PnL")
  })
})

describe("testerDisclosureRows", () => {
  it("never fabricates the outlier or cost labels for a run without R", () => {
    const values = testerDisclosureRows(RESULT, CONTEXT).map((row) => row.value)
    expect(values.some((value) => value.includes("OUTLIER-CARRIED"))).toBe(false)
    expect(values.some((value) => value.includes("COST-FRAGILE"))).toBe(false)
  })
})

describe("buildTesterPdf", () => {
  it("produces a readable PDF whose text carries the disclosure blocks", () => {
    const lines = buildTesterReportLines(RESULT, METRICS, CONTEXT)
    const pdf = buildTesterPdf(lines, "DaChart Strategy Tester -- ACE SR Break")
    const text = Buffer.from(pdf).toString("latin1")
    expect(text.startsWith("%PDF-1.4")).toBe(true)
    expect(text).toContain("%%EOF")
    expect(text).toContain("(Origin)")
    expect(text).toContain("(Outliers)")
    expect(text).toContain("(Cost fragility)")
    expect(text).toContain("(Gate variants)")
    expect(text).toContain("not supplied")
    expect(text).toContain("No walk-forward gate variants were supplied with this result.")
    expect(text).toContain("Net profit: 93.36")
  })

  it("paginates long reports instead of overflowing one page", () => {
    const lines = Array.from({ length: 200 }, (_, index) => `Line ${index}`)
    const pdf = buildTesterPdf(lines, "Long")
    const text = Buffer.from(pdf).toString("latin1")
    expect(text).toContain("/Count 4")
    expect(text).toContain("(Line 199)")
  })
})

describe("testerExportFilename", () => {
  it("names the file strategy, symbol, timeframe and a local stamp", () => {
    const now = new Date(2026, 11, 28, 8, 5)
    expect(testerExportFilename("ACE SR Break", "BTCUSDT", "4h", now, "csv")).toBe(
      "ACE-SR-Break-BTCUSDT-4h-20261228-0805.csv",
    )
    expect(testerExportFilename("ACE SR Break", "BTCUSDT", "4h", now, "pdf")).toBe(
      "ACE-SR-Break-BTCUSDT-4h-20261228-0805.pdf",
    )
  })

  it("omits the segments the run does not have", () => {
    const now = new Date(2026, 11, 28, 8, 5)
    expect(testerExportFilename("ACE SR Break", undefined, undefined, now, "csv")).toBe(
      "ACE-SR-Break-20261228-0805.csv",
    )
  })
})
