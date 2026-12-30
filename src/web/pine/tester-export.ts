import { type PinePropertyView } from "../../shared/pine-property-view.js"
import { type PineRunResult } from "../../shared/pine-run-result.js"
import { propertyByKey } from "../../shared/tester-properties.js"
import {
  computeCostFragility,
  computeOutlierStats,
  computeRunSpan,
  resolveGateVariants,
} from "../../shared/result-blocks.js"
import type { ResultTrade } from "../../shared/results.js"
import type { StrategyMetrics } from "../../shared/strategy-metrics.js"
import { formatNumber as formatLocaleNumber, i18n } from "../i18n"
import { formatIsoMinute, pad2 } from "../time-format"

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
  /**
   * The effective strategy properties of the run, so the export's
   * origin block states the capital and cost basis the result was
   * measured on. Absent for results that carry none (studies).
   */
  readonly properties?: readonly PinePropertyView[] | undefined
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

// Resolved at call time, never cached: an export follows the locale
// active when it is generated, not the one at module load.
function notSupplied(): string {
  return i18n.global.t("results.export.notSupplied")
}

function formatNumber(value: number, digits = 2): string {
  return formatLocaleNumber(value, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

function blockValue(value: number | undefined): string {
  return value === undefined ? notSupplied() : formatNumber(value)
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
  const t = (key: string): string => i18n.global.t(key)
  const money = (value: number | undefined): string =>
    value === undefined ? notSupplied() : formatNumber(value)
  const pct = (value: number | undefined, digits = 2): string =>
    value === undefined ? notSupplied() : `${formatNumber(value, digits)}%`
  const rows: TesterExportRow[] = [
    {
      label: t("results.export.summaryLabels.netProfit"),
      value:
        metrics.netProfitPct === undefined
          ? formatNumber(metrics.netProfit)
          : `${formatNumber(metrics.netProfit)} (${pct(metrics.netProfitPct)})`,
    },
  ]
  if (context.symbolId !== undefined) {
    const total = context.fundingTotal ?? undefined
    const notAvailable = t("results.export.notAvailable")
    rows.push(
      {
        label: t("results.export.summaryLabels.funding"),
        value: total === undefined ? notAvailable : formatNumber(total),
      },
      {
        label: t("results.export.summaryLabels.netProfitInclFunding"),
        value: total === undefined ? notAvailable : formatNumber(metrics.netProfit + total),
      },
    )
  }
  rows.push(
    { label: t("results.export.summaryLabels.grossProfit"), value: money(metrics.grossProfit) },
    { label: t("results.export.summaryLabels.grossLoss"), value: money(metrics.grossLoss) },
    { label: t("results.export.summaryLabels.profitFactor"), value: money(metrics.profitFactor) },
    {
      label: t("results.export.summaryLabels.maxDrawdown"),
      value:
        metrics.maxDrawdown === undefined
          ? notSupplied()
          : metrics.maxDrawdownPct === undefined
            ? formatNumber(-Math.abs(metrics.maxDrawdown))
            : `${formatNumber(-Math.abs(metrics.maxDrawdown))} (${pct(-Math.abs(metrics.maxDrawdownPct))})`,
    },
    {
      label: t("results.export.summaryLabels.buyAndHoldReturn"),
      value: pct(metrics.buyAndHoldReturnPct),
    },
    {
      label: t("results.export.summaryLabels.totalClosedTrades"),
      value: String(metrics.totalTrades),
    },
    {
      label: t("results.export.summaryLabels.percentProfitable"),
      value: pct(metrics.percentProfitable, 1),
    },
    {
      label: t("results.export.summaryLabels.winningTrades"),
      value: String(metrics.winningTrades),
    },
    {
      label: t("results.export.summaryLabels.losingTrades"),
      value: String(metrics.losingTrades),
    },
    { label: t("results.export.summaryLabels.avgTrade"), value: money(metrics.avgTrade) },
    {
      label: t("results.export.summaryLabels.avgWinningTrade"),
      value: money(metrics.avgWinningTrade),
    },
    {
      label: t("results.export.summaryLabels.avgLosingTrade"),
      value: money(metrics.avgLosingTrade),
    },
    {
      label: t("results.export.summaryLabels.largestWinningTrade"),
      value: money(metrics.largestWinningTrade),
    },
    {
      label: t("results.export.summaryLabels.largestLosingTrade"),
      value: money(metrics.largestLosingTrade),
    },
    {
      label: t("results.export.summaryLabels.avgBarsInTrade"),
      value:
        metrics.avgBarsInTrade === undefined
          ? notSupplied()
          : formatNumber(metrics.avgBarsInTrade, 1),
    },
    { label: t("results.export.summaryLabels.sharpeRatio"), value: money(metrics.sharpeRatio) },
    { label: t("results.export.summaryLabels.sortinoRatio"), value: money(metrics.sortinoRatio) },
    { label: t("results.export.summaryLabels.calmarRatio"), value: money(metrics.calmarRatio) },
    {
      label: t("results.export.summaryLabels.sternScore"),
      value: formatNumber(metrics.sternScore, 1),
    },
  )
  return rows
}

// The run's capital and cost basis, as origin rows: an exported
// result that hides whether it ran with 0% commission and 0
// slippage carries the tester's old defect in portable form.
function propertyDisclosureRows(context: TesterExportContext): TesterDisclosureRow[] {
  const views = context.properties ?? []
  const capital = propertyByKey(views, "initial_capital")
  if (capital === undefined) {
    return []
  }
  const t = (key: string): string => i18n.global.t(key)
  const origin = t("results.blocks.origin")
  const num = (value: number): string =>
    formatLocaleNumber(value, { minimumFractionDigits: 0, maximumFractionDigits: 2 })
  const valueText = (view: PinePropertyView | undefined): string =>
    view === undefined
      ? notSupplied()
      : typeof view.current === "number"
        ? num(view.current)
        : String(view.current)
  const qtyType = propertyByKey(views, "default_qty_type")
  const qtyValue = propertyByKey(views, "default_qty_value")
  const commissionType = propertyByKey(views, "commission_type")
  const commissionValue = propertyByKey(views, "commission_value")
  const slippage = propertyByKey(views, "slippage")
  return [
    { block: origin, item: t("results.origin.initialCapital"), value: valueText(capital) },
    {
      block: origin,
      item: t("results.origin.orderSize"),
      value: `${valueText(qtyValue)} (${valueText(qtyType)})`,
    },
    {
      block: origin,
      item: t("results.origin.commission"),
      value: `${valueText(commissionValue)} (${valueText(commissionType)})`,
    },
    {
      block: origin,
      item: t("results.origin.slippage"),
      value: `${valueText(slippage)} ${t("results.origin.ticks")}`,
    },
  ]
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
  const t = (key: string, named?: Record<string, unknown>): string =>
    named === undefined ? i18n.global.t(key) : i18n.global.t(key, named)
  const origin = t("results.blocks.origin")
  const outlierBlock = t("results.blocks.outliers")
  const costBlock = t("results.blocks.costFragility")
  const gateBlock = t("results.blocks.gateVariants")
  const rows: TesterDisclosureRow[] = [
    {
      block: origin,
      item: t("results.origin.fidelity"),
      value: t("results.export.fidelityValue"),
    },
    { block: origin, item: t("results.origin.fillModel"), value: notSupplied() },
    { block: origin, item: t("results.origin.universe"), value: notSupplied() },
    {
      block: origin,
      item: t("results.export.symbolSource"),
      value:
        context.symbolId === undefined
          ? notSupplied()
          : `${context.symbolId} / ${context.source ?? notSupplied()}`,
    },
    {
      block: origin,
      item: t("results.origin.timeframe"),
      value: context.timeframe ?? notSupplied(),
    },
    ...propertyDisclosureRows(context),
    {
      block: origin,
      item: t("results.origin.tradesPerMonth"),
      value: blockValue(span.tradesPerMonth),
    },
    {
      block: origin,
      item: t("results.origin.period"),
      value:
        span.startMs === undefined || span.endMs === undefined
          ? notSupplied()
          : `${formatIsoMinute(span.startMs)} - ${formatIsoMinute(span.endMs)}`,
    },
    { block: outlierBlock, item: t("results.export.avgR"), value: blockValue(outliers.avgR) },
    {
      block: outlierBlock,
      item: t("results.outliers.avgRExTop5"),
      value: blockValue(outliers.avgRExTop5),
    },
    {
      block: outlierBlock,
      item: t("results.outliers.avgRExBest"),
      value: blockValue(outliers.avgRExBest),
    },
    {
      block: outlierBlock,
      item: t("results.outliers.medianR"),
      value: blockValue(outliers.medianR),
    },
    {
      block: outlierBlock,
      item: t("results.outliers.top5Share"),
      value: blockValue(outliers.top5SharePct),
    },
  ]
  if (outliers.outlierCarried) {
    rows.push({
      block: outlierBlock,
      item: t("results.export.label"),
      value: t("results.export.outlierCarried"),
    })
  }
  rows.push(
    {
      block: costBlock,
      item: t("results.cost.medianHoldBars"),
      value: blockValue(costs.medianHoldBars),
    },
    {
      block: costBlock,
      item: t("results.cost.totalCostShare"),
      value: blockValue(costs.totalCostSharePct),
    },
    {
      block: costBlock,
      item: t("results.cost.netAvgRAt2x"),
      value: blockValue(costs.netAvgRAt2xCosts),
    },
  )
  if (costs.costFragile) {
    rows.push({
      block: costBlock,
      item: t("results.export.label"),
      value: t("results.export.costFragile"),
    })
  }
  if (gates === undefined) {
    rows.push({
      block: gateBlock,
      item: t("results.export.note"),
      value: t("results.blocks.gatesNone"),
    })
  }
  for (const [item, variant] of [
    [t("results.gates.ungated"), gates?.ungated],
    [t("results.gates.foldGated"), gates?.foldGated],
    [t("results.gates.pairGated"), gates?.pairGated],
    [t("results.gates.bothGated"), gates?.bothGated],
  ] as const) {
    const parts: string[] = []
    if (variant?.avgR !== undefined) {
      parts.push(t("results.gates.avgR", { value: formatNumber(variant.avgR) }))
    }
    if (variant?.totalR !== undefined) {
      parts.push(t("results.gates.totalR", { value: formatNumber(variant.totalR) }))
    }
    if (variant?.trades !== undefined) {
      parts.push(
        i18n.global.t(
          "results.list.trades",
          { count: formatNumber(variant.trades, 0) },
          variant.trades,
        ),
      )
    }
    rows.push({
      block: gateBlock,
      item,
      value: parts.length > 0 ? parts.join(" / ") : notSupplied(),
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

// The trade table's headings, built per call: they are display text
// in the exported file (nothing parses them back), so they follow the
// active locale like every other export string.
export function testerTradeColumns(): readonly string[] {
  const t = (key: string): string => i18n.global.t(key)
  return [
    t("results.export.columns.entryTime"),
    t("results.export.columns.exitTime"),
    t("results.export.columns.side"),
    t("results.export.columns.entryPrice"),
    t("results.export.columns.exitPrice"),
    t("results.export.columns.qty"),
    t("results.export.columns.r"),
    t("results.export.columns.pnl"),
  ]
}

export function buildTesterCsv(
  result: PineRunResult,
  metrics: StrategyMetrics,
  context: TesterExportContext,
): string {
  const t = (key: string): string => i18n.global.t(key)
  const lines: string[] = []
  lines.push(csvRow([t("results.export.title")]))
  lines.push(csvRow([t("results.export.strategy"), context.strategyName]))
  lines.push(csvRow([t("results.export.symbol"), context.symbolId ?? notSupplied()]))
  lines.push(csvRow([t("results.export.source"), context.source ?? notSupplied()]))
  lines.push(csvRow([t("results.export.timeframe"), context.timeframe ?? notSupplied()]))
  lines.push(csvRow([t("results.export.exportedUtc"), context.exportedAt.toISOString()]))
  lines.push("")
  lines.push(csvRow([t("results.export.summary")]))
  lines.push(csvRow([t("results.export.metric"), t("results.export.value")]))
  for (const row of testerSummaryRows(metrics, context)) {
    lines.push(csvRow([row.label, row.value]))
  }
  lines.push("")
  lines.push(csvRow([t("results.export.disclosure")]))
  lines.push(
    csvRow([t("results.export.block"), t("results.export.item"), t("results.export.value")]),
  )
  for (const row of testerDisclosureRows(result, context)) {
    lines.push(csvRow([row.block, row.item, row.value]))
  }
  lines.push("")
  lines.push(csvRow([t("results.export.trades")]))
  const hasFunding = context.fundingByTrade !== undefined
  const columns = testerTradeColumns()
  lines.push(csvRow(hasFunding ? [...columns, t("results.export.columns.funding")] : columns))
  result.trades.forEach((trade, index) => {
    const cells = [
      formatIsoMinute(trade.entryTimeMs),
      formatIsoMinute(trade.exitTimeMs),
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
  const t = (key: string, named?: Record<string, unknown>): string =>
    named === undefined ? i18n.global.t(key) : i18n.global.t(key, named)
  const lines: string[] = []
  lines.push(t("results.export.reportTitle", { name: context.strategyName }))
  lines.push(
    t("results.export.reportMeta", {
      symbol: context.symbolId ?? notSupplied(),
      source: context.source ?? notSupplied(),
      timeframe: context.timeframe ?? notSupplied(),
    }),
  )
  lines.push(t("results.export.exportedLine", { stamp: context.exportedAt.toISOString() }))
  lines.push("")
  lines.push(t("results.export.summary"))
  for (const row of testerSummaryRows(metrics, context)) {
    lines.push(`${row.label}: ${row.value}`)
  }
  lines.push("")
  lines.push(t("results.export.disclosure"))
  let block: string | undefined
  for (const row of testerDisclosureRows(result, context)) {
    if (row.block !== block) {
      block = row.block
      lines.push(block)
    }
    lines.push(`  ${row.item}: ${row.value}`)
  }
  lines.push("")
  lines.push(t("results.export.trades"))
  if (result.trades.length === 0) {
    lines.push(t("results.export.noClosedTrades"))
  }
  result.trades.forEach((trade, index) => {
    const funding = context.fundingByTrade?.[index]
    const fundingText =
      context.fundingByTrade === undefined
        ? ""
        : `  ${t("results.export.funding")} ${funding === undefined || funding === null ? t("results.export.na") : formatNumber(funding)}`
    lines.push(
      `${formatIsoMinute(trade.entryTimeMs)} -> ${formatIsoMinute(trade.exitTimeMs)}  ` +
        `${trade.direction === "long" ? "Long" : "Short"}  ` +
        `${formatNumber(trade.entryPrice)} -> ${formatNumber(trade.exitPrice)}  ` +
        `${t("results.export.qty")} ${formatNumber(trade.qty, 4)}  ${t("results.export.pnl")} ${formatNumber(trade.pnl)}${fundingText}`,
    )
  })
  return lines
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
