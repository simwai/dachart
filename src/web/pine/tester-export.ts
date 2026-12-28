import type { PineRunResult } from "../../shared/pine.js"
import {
  computeCostFragility,
  computeOutlierStats,
  computeRunSpan,
  resolveGateVariants,
} from "../../shared/result-blocks.js"
import type { ResultTrade } from "../../shared/results.js"
import type { StrategyMetrics } from "../../shared/strategy-metrics.js"

// The tester export exists so a result can be talked about honestly
// away from the screen, so it carries the same disclosure blocks the
// Results view renders, computed by the same shared functions. What a
// tester run cannot supply stays "not supplied": its trades carry
// money P&L without a per-trade risk figure, so there is no R, and
// without R the outlier and cost-share figures do not exist.

export interface TesterExportContext {
  readonly strategyName: string
  readonly symbolId: string | undefined
  readonly source: string | undefined
  readonly timeframe: string | undefined
  readonly exportedAt: Date
  /**
   * Funding per trade, aligned with the result's trade order; null
   * where a trade has no settled funding figure. Absent when the
   * tester tracks no funding for this result at all.
   */
  readonly fundingByTrade?: readonly (number | null)[] | undefined
  /** Total funding over the result; null when not available. */
  readonly fundingTotal?: number | null | undefined
}

export interface TesterExportRow {
  readonly label: string
  readonly value: string
}

export interface TesterDisclosureRow {
  readonly block: string
  readonly item: string
  readonly value: string
}

const NOT_SUPPLIED = "not supplied"

function formatNumber(value: number, digits = 2): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

function blockValue(value: number | undefined): string {
  return value === undefined ? NOT_SUPPLIED : formatNumber(value)
}

function formatTimeMs(timeMs: number): string {
  return new Date(timeMs).toISOString().slice(0, 16).replace("T", " ")
}

// The shared block math speaks the research pipeline's trade shape.
// The fields it never reads (symbol, size, money) are mapped for the
// type only; the fields it does read -- times, and R, which tester
// trades honestly do not carry -- are the run's own.
function asResultTrades(result: PineRunResult, symbolId: string | undefined): ResultTrade[] {
  return result.trades.map((trade) => ({
    id: trade.id,
    symbolId: symbolId ?? "",
    direction: trade.direction,
    entryTimeMs: trade.entryTimeMs,
    exitTimeMs: trade.exitTimeMs,
    entryPrice: trade.entryPrice,
    exitPrice: trade.exitPrice,
    size: trade.qty,
    pnlCents: Math.round(trade.pnl * 100),
  }))
}

export function testerSummaryRows(
  metrics: StrategyMetrics,
  context: TesterExportContext,
): TesterExportRow[] {
  const money = (value: number | undefined): string =>
    value === undefined ? NOT_SUPPLIED : formatNumber(value)
  const pct = (value: number | undefined, digits = 2): string =>
    value === undefined ? NOT_SUPPLIED : `${formatNumber(value, digits)}%`
  const rows: TesterExportRow[] = [
    {
      label: "Net profit",
      value:
        metrics.netProfitPct === undefined
          ? formatNumber(metrics.netProfit)
          : `${formatNumber(metrics.netProfit)} (${pct(metrics.netProfitPct)})`,
    },
  ]
  if (context.symbolId !== undefined) {
    const total = context.fundingTotal ?? undefined
    rows.push(
      { label: "Funding", value: total === undefined ? "not available" : formatNumber(total) },
      {
        label: "Net profit incl. funding",
        value: total === undefined ? "not available" : formatNumber(metrics.netProfit + total),
      },
    )
  }
  rows.push(
    { label: "Gross profit", value: money(metrics.grossProfit) },
    { label: "Gross loss", value: money(metrics.grossLoss) },
    { label: "Profit factor", value: money(metrics.profitFactor) },
    {
      label: "Max drawdown",
      value:
        metrics.maxDrawdown === undefined
          ? NOT_SUPPLIED
          : metrics.maxDrawdownPct === undefined
            ? formatNumber(-Math.abs(metrics.maxDrawdown))
            : `${formatNumber(-Math.abs(metrics.maxDrawdown))} (${pct(-Math.abs(metrics.maxDrawdownPct))})`,
    },
    { label: "Buy & hold return", value: pct(metrics.buyAndHoldReturnPct) },
    { label: "Total closed trades", value: String(metrics.totalTrades) },
    { label: "Percent profitable", value: pct(metrics.percentProfitable, 1) },
    { label: "Winning trades", value: String(metrics.winningTrades) },
    { label: "Losing trades", value: String(metrics.losingTrades) },
    { label: "Avg trade", value: money(metrics.avgTrade) },
    { label: "Avg winning trade", value: money(metrics.avgWinningTrade) },
    { label: "Avg losing trade", value: money(metrics.avgLosingTrade) },
    { label: "Largest winning trade", value: money(metrics.largestWinningTrade) },
    { label: "Largest losing trade", value: money(metrics.largestLosingTrade) },
    {
      label: "Avg bars in trade",
      value:
        metrics.avgBarsInTrade === undefined
          ? NOT_SUPPLIED
          : formatNumber(metrics.avgBarsInTrade, 1),
    },
    { label: "Sharpe ratio", value: money(metrics.sharpeRatio) },
    { label: "Sortino ratio", value: money(metrics.sortinoRatio) },
  )
  return rows
}

export function testerDisclosureRows(
  result: PineRunResult,
  context: TesterExportContext,
): TesterDisclosureRow[] {
  const trades = asResultTrades(result, context.symbolId)
  const metrics = {}
  const span = computeRunSpan(
    trades,
    result.equity.map((point) => ({ timeMs: point.timeMs, value: point.equity })),
  )
  const outliers = computeOutlierStats(metrics, trades)
  const costs = computeCostFragility(metrics, trades, context.timeframe ?? "")
  const gates = resolveGateVariants(metrics)
  const rows: TesterDisclosureRow[] = [
    {
      block: "Origin",
      item: "Fidelity",
      value: "Engine output for these bars and settings -- visual check only, not a measurement.",
    },
    { block: "Origin", item: "Fill model", value: NOT_SUPPLIED },
    { block: "Origin", item: "Universe", value: NOT_SUPPLIED },
    {
      block: "Origin",
      item: "Symbol / Source",
      value:
        context.symbolId === undefined
          ? NOT_SUPPLIED
          : `${context.symbolId} / ${context.source ?? NOT_SUPPLIED}`,
    },
    { block: "Origin", item: "Timeframe", value: context.timeframe ?? NOT_SUPPLIED },
    { block: "Origin", item: "Trades / month", value: blockValue(span.tradesPerMonth) },
    {
      block: "Origin",
      item: "Period",
      value:
        span.startMs === undefined || span.endMs === undefined
          ? NOT_SUPPLIED
          : `${formatTimeMs(span.startMs)} - ${formatTimeMs(span.endMs)}`,
    },
    { block: "Outliers", item: "Avg R", value: blockValue(outliers.avgR) },
    { block: "Outliers", item: "Avg R ex top 5", value: blockValue(outliers.avgRExTop5) },
    { block: "Outliers", item: "Avg R ex best trade", value: blockValue(outliers.avgRExBest) },
    { block: "Outliers", item: "Median R", value: blockValue(outliers.medianR) },
    {
      block: "Outliers",
      item: "Top-5 share of total R %",
      value: blockValue(outliers.top5SharePct),
    },
  ]
  if (outliers.outlierCarried) {
    rows.push({
      block: "Outliers",
      item: "Label",
      value:
        "OUTLIER-CARRIED -- avg R ex top 5 is not positive; the headline rests on the five best trades.",
    })
  }
  rows.push(
    {
      block: "Cost fragility",
      item: "Median hold (bars)",
      value: blockValue(costs.medianHoldBars),
    },
    {
      block: "Cost fragility",
      item: "Total costs, share of gross R %",
      value: blockValue(costs.totalCostSharePct),
    },
    {
      block: "Cost fragility",
      item: "Net avg R @2x costs",
      value: blockValue(costs.netAvgRAt2xCosts),
    },
  )
  if (costs.costFragile) {
    rows.push({
      block: "Cost fragility",
      item: "Label",
      value: "COST-FRAGILE -- the sign flips at 2x total costs.",
    })
  }
  if (gates === undefined) {
    rows.push({
      block: "Gate variants",
      item: "Note",
      value: "No walk-forward gate variants were supplied with this result.",
    })
  }
  for (const [item, variant] of [
    ["Ungated", gates?.ungated],
    ["Fold-gated", gates?.foldGated],
    ["Pair-gated", gates?.pairGated],
    ["Both gates", gates?.bothGated],
  ] as const) {
    const parts: string[] = []
    if (variant?.avgR !== undefined) {
      parts.push(`avg R ${formatNumber(variant.avgR)}`)
    }
    if (variant?.totalR !== undefined) {
      parts.push(`total R ${formatNumber(variant.totalR)}`)
    }
    if (variant?.trades !== undefined) {
      parts.push(`${formatNumber(variant.trades, 0)} trades`)
    }
    rows.push({
      block: "Gate variants",
      item,
      value: parts.length > 0 ? parts.join(" / ") : NOT_SUPPLIED,
    })
  }
  return rows
}

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

function csvRow(cells: readonly string[]): string {
  return cells.map(csvCell).join(",")
}

export const TESTER_TRADE_COLUMNS: readonly string[] = [
  "Entry time (UTC)",
  "Exit time (UTC)",
  "Side",
  "Entry price",
  "Exit price",
  "Qty",
  "R",
  "PnL",
]

export function buildTesterCsv(
  result: PineRunResult,
  metrics: StrategyMetrics,
  context: TesterExportContext,
): string {
  const lines: string[] = []
  lines.push(csvRow(["DaChart Strategy Tester export"]))
  lines.push(csvRow(["Strategy", context.strategyName]))
  lines.push(csvRow(["Symbol", context.symbolId ?? NOT_SUPPLIED]))
  lines.push(csvRow(["Source", context.source ?? NOT_SUPPLIED]))
  lines.push(csvRow(["Timeframe", context.timeframe ?? NOT_SUPPLIED]))
  lines.push(csvRow(["Exported (UTC)", context.exportedAt.toISOString()]))
  lines.push("")
  lines.push(csvRow(["Summary"]))
  lines.push(csvRow(["Metric", "Value"]))
  for (const row of testerSummaryRows(metrics, context)) {
    lines.push(csvRow([row.label, row.value]))
  }
  lines.push("")
  lines.push(csvRow(["Disclosure"]))
  lines.push(csvRow(["Block", "Item", "Value"]))
  for (const row of testerDisclosureRows(result, context)) {
    lines.push(csvRow([row.block, row.item, row.value]))
  }
  lines.push("")
  lines.push(csvRow(["Trades"]))
  const hasFunding = context.fundingByTrade !== undefined
  lines.push(csvRow(hasFunding ? [...TESTER_TRADE_COLUMNS, "Funding"] : TESTER_TRADE_COLUMNS))
  result.trades.forEach((trade, index) => {
    const cells = [
      formatTimeMs(trade.entryTimeMs),
      formatTimeMs(trade.exitTimeMs),
      trade.direction === "long" ? "Long" : "Short",
      formatNumber(trade.entryPrice),
      formatNumber(trade.exitPrice),
      formatNumber(trade.qty, 4),
      "",
      formatNumber(trade.pnl),
    ]
    if (hasFunding) {
      const funding = context.fundingByTrade?.[index]
      cells.push(funding === undefined || funding === null ? "" : formatNumber(funding))
    }
    lines.push(csvRow(cells))
  })
  return `${lines.join("\n")}\n`
}

export function buildTesterReportLines(
  result: PineRunResult,
  metrics: StrategyMetrics,
  context: TesterExportContext,
): string[] {
  const lines: string[] = []
  lines.push(`DaChart Strategy Tester -- ${context.strategyName}`)
  lines.push(
    `Symbol: ${context.symbolId ?? NOT_SUPPLIED}  Source: ${context.source ?? NOT_SUPPLIED}  Timeframe: ${context.timeframe ?? NOT_SUPPLIED}`,
  )
  lines.push(`Exported (UTC): ${context.exportedAt.toISOString()}`)
  lines.push("")
  lines.push("Summary")
  for (const row of testerSummaryRows(metrics, context)) {
    lines.push(`${row.label}: ${row.value}`)
  }
  lines.push("")
  lines.push("Disclosure")
  let block: string | undefined
  for (const row of testerDisclosureRows(result, context)) {
    if (row.block !== block) {
      block = row.block
      lines.push(block)
    }
    lines.push(`  ${row.item}: ${row.value}`)
  }
  lines.push("")
  lines.push("Trades")
  if (result.trades.length === 0) {
    lines.push("No closed trades on these bars.")
  }
  result.trades.forEach((trade, index) => {
    const funding = context.fundingByTrade?.[index]
    const fundingText =
      context.fundingByTrade === undefined
        ? ""
        : `  Funding ${funding === undefined || funding === null ? "n/a" : formatNumber(funding)}`
    lines.push(
      `${formatTimeMs(trade.entryTimeMs)} -> ${formatTimeMs(trade.exitTimeMs)}  ` +
        `${trade.direction === "long" ? "Long" : "Short"}  ` +
        `${formatNumber(trade.entryPrice)} -> ${formatNumber(trade.exitPrice)}  ` +
        `Qty ${formatNumber(trade.qty, 4)}  PnL ${formatNumber(trade.pnl)}${fundingText}`,
    )
  })
  return lines
}

function pad2(value: number): string {
  return String(value).padStart(2, "0")
}

function sanitizeSegment(value: string): string {
  return value.replace(/[^A-Za-z0-9-_]+/g, "-").replace(/^-+|-+$/g, "")
}

export function testerExportFilename(
  strategyName: string,
  symbolId: string | undefined,
  timeframe: string | undefined,
  now: Date,
  extension: "csv" | "pdf",
): string {
  const stamp =
    `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}` +
    `-${pad2(now.getHours())}${pad2(now.getMinutes())}`
  const segments = [strategyName, symbolId, timeframe]
    .filter((segment): segment is string => segment !== undefined && segment !== "")
    .map(sanitizeSegment)
    .filter((segment) => segment !== "")
  return `${segments.join("-")}-${stamp}.${extension}`
}

// A hand-rolled minimal PDF writer instead of a library: the report
// is plain text lines, and a full PDF library (jsPDF, ~350 KB) buys
// nothing for laying out lines on A4 pages. The streams stay
// uncompressed so the document's text remains greppable, which is
// what makes the disclosure blocks verifiable in the file itself.
const PDF_PAGE_WIDTH = 595
const PDF_PAGE_HEIGHT = 842
const PDF_MARGIN = 48
const PDF_LEADING = 13
const PDF_BODY_SIZE = 9.5
const PDF_TITLE_SIZE = 13
const PDF_LINES_PER_PAGE = Math.floor((PDF_PAGE_HEIGHT - PDF_MARGIN * 2) / PDF_LEADING)

function pdfEscapeText(text: string): string {
  let escaped = ""
  for (const char of text) {
    const code = char.codePointAt(0) ?? 63
    if (char === "\\" || char === "(" || char === ")") {
      escaped += `\\${char}`
    } else if (code >= 32 && code <= 126) {
      escaped += char
    } else if (char === "—") {
      escaped += "\\227"
    } else if (char === "–") {
      escaped += "\\226"
    } else if (char === "·") {
      escaped += "\\267"
    } else {
      escaped += "?"
    }
  }
  return escaped
}

function pdfPageContent(lines: readonly string[], firstPage: boolean): string {
  const parts: string[] = ["BT"]
  let y = PDF_PAGE_HEIGHT - PDF_MARGIN
  lines.forEach((line, index) => {
    const isTitle = firstPage && index === 0
    parts.push(
      `/${isTitle ? "F2" : "F1"} ${isTitle ? PDF_TITLE_SIZE : PDF_BODY_SIZE} Tf`,
      `1 0 0 1 ${PDF_MARGIN} ${y} Tm`,
      `(${pdfEscapeText(line)}) Tj`,
    )
    y -= PDF_LEADING
  })
  parts.push("ET")
  return parts.join("\n")
}

export function buildTesterPdf(lines: readonly string[], title: string): Uint8Array<ArrayBuffer> {
  const pages: string[][] = []
  for (let index = 0; index < lines.length; index += PDF_LINES_PER_PAGE) {
    pages.push(lines.slice(index, index + PDF_LINES_PER_PAGE))
  }
  if (pages.length === 0) {
    pages.push([])
  }
  const objects: string[] = []
  // Object ids: 1 catalog, 2 pages, 3/4 fonts, then page + content
  // pairs from 5 on.
  let nextId = 5
  const pageIds: number[] = []
  const contentIds: number[] = []
  for (let page = 0; page < pages.length; page += 1) {
    pageIds.push(nextId)
    nextId += 1
    contentIds.push(nextId)
    nextId += 1
  }
  objects[1] = `<< /Type /Catalog /Pages 2 0 R /Title (${pdfEscapeText(title)}) >>`
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`
  objects[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`
  objects[4] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`
  pages.forEach((pageLines, pageIndex) => {
    const pageId = pageIds[pageIndex] ?? 0
    const contentId = contentIds[pageIndex] ?? 0
    const content = pdfPageContent(pageLines, pageIndex === 0)
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_PAGE_WIDTH} ${PDF_PAGE_HEIGHT}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`
    objects[contentId] = content
  })
  let pdf = "%PDF-1.4\n"
  const offsets: number[] = [0]
  for (let id = 1; id < nextId; id += 1) {
    offsets[id] = pdf.length
    const body = objects[id] ?? ""
    if (contentIds.includes(id)) {
      pdf += `${id} 0 obj\n<< /Length ${body.length} >>\nstream\n${body}\nendstream\nendobj\n`
    } else {
      pdf += `${id} 0 obj\n${body}\nendobj\n`
    }
  }
  const xrefStart = pdf.length
  pdf += `xref\n0 ${nextId}\n`
  pdf += "0000000000 65535 f \n"
  for (let id = 1; id < nextId; id += 1) {
    pdf += `${String(offsets[id] ?? 0).padStart(10, "0")} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${nextId} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  const bytes = new Uint8Array(pdf.length)
  for (let index = 0; index < pdf.length; index += 1) {
    bytes[index] = pdf.charCodeAt(index) & 0xff
  }
  return bytes
}

export function downloadTesterExport(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename
  anchor.click()
  // The object URL only has to survive the click's hand-off to the
  // download manager; revoking on the next tick keeps it alive for
  // exactly that and no longer.
  setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 0)
}
