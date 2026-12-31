import type { PaperFundingView, PaperInstanceView, PaperTradeView } from "@dachart/shared/paper.js"

/**
 * The per-instance CSV export (spec §7.3): the same builder shape as
 * the tester export — origin block, summary block, disclosure block,
 * then the trades table with the tester's columns plus the funding
 * column — so a paper export and a tester export of the same
 * strategy on the same range can be diffed side by side. The tester
 * export localises its labels through the web i18n; this twin is
 * produced by the paper service, which has no locale, so the labels
 * are the tester's English ones and the numbers are plain.
 */
export interface PaperExportInput {
  readonly instance: PaperInstanceView
  readonly effectiveProperties: readonly {
    readonly key: string
    readonly title: string
    readonly current: number | string | boolean
  }[]
  readonly trades: readonly PaperTradeView[]
  readonly funding: readonly PaperFundingView[]
  readonly exportedAt: Date
}

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

function csvRow(cells: readonly string[]): string {
  return cells.map(csvCell).join(",")
}

function formatNumber(value: number, digits = 2): string {
  return value.toFixed(digits)
}

function formatIsoMinute(timeMs: number): string {
  const date = new Date(timeMs)
  const pad = (part: number): string => String(part).padStart(2, "0")
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`
}

export function paperExportFilename(instance: PaperInstanceView, exportedAt: Date): string {
  const stamp = exportedAt.toISOString().slice(0, 10)
  const slug = instance.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return `dachart-paper-${slug === "" ? instance.id : slug}-${stamp}.csv`
}

export function buildPaperCsv(input: PaperExportInput): string {
  const { instance } = input
  const lines: string[] = []
  lines.push(csvRow(["DaChart Paper Trading export"]))
  lines.push(csvRow(["Strategy", instance.scriptName]))
  lines.push(csvRow(["Symbol", instance.symbolId]))
  lines.push(csvRow(["Source", instance.source]))
  lines.push(csvRow(["Timeframe", instance.timeframe]))
  lines.push(csvRow(["Exported (UTC)", input.exportedAt.toISOString()]))
  lines.push("")
  lines.push(csvRow(["Summary"]))
  lines.push(csvRow(["Metric", "Value"]))
  const summary: [string, string][] = [
    ["Status", instance.status],
    ["Capital", formatNumber(instance.capital)],
    ["Cash", formatNumber(instance.cash)],
    ["Equity", formatNumber(instance.equity)],
    ["Net P&L", formatNumber(instance.netPnl)],
    ["Closed trades", String(instance.tradeCount)],
    [
      "Funding",
      instance.fundingTotal === null ? "not available" : formatNumber(instance.fundingTotal),
    ],
    ["Funding complete", instance.fundingIncomplete ? "no" : "yes"],
  ]
  for (const [label, value] of summary) {
    lines.push(csvRow([label, value]))
  }
  lines.push("")
  lines.push(csvRow(["Disclosure"]))
  lines.push(csvRow(["Block", "Item", "Value"]))
  for (const property of input.effectiveProperties) {
    lines.push(csvRow(["Effective properties", property.title, String(property.current)]))
  }
  const uncovered = input.funding.filter((line) => line.amount === null).length
  const disclosure: [string, string][] = [
    ["Execution model", "Closed candles only; entries fill at the next bar's open"],
    ["Execution model", "Exits are evaluated on bar closes (close-cross)"],
    [
      "Funding basis",
      "Booked per settlement at the source's real rate; sign by position direction",
    ],
    [
      "Funding coverage",
      uncovered === 0
        ? "Every settlement in this record was covered"
        : `${uncovered} settlement(s) uncovered — amount unknown, never zero-filled`,
    ],
    [
      "Nature",
      "Paper trading is a simulation on live prices under this engine's rules; it is not a promise of any live result",
    ],
  ]
  for (const [item, value] of disclosure) {
    lines.push(csvRow(["Execution", item, value]))
  }
  lines.push("")
  lines.push(csvRow(["Trades"]))
  lines.push(
    csvRow([
      "Entry time (UTC)",
      "Exit time (UTC)",
      "Side",
      "Entry price",
      "Exit price",
      "Qty",
      "R",
      "PnL",
      "Funding",
    ]),
  )
  for (const trade of input.trades) {
    lines.push(
      csvRow([
        formatIsoMinute(trade.entryTimeMs),
        formatIsoMinute(trade.exitTimeMs),
        trade.direction === "long" ? "Long" : "Short",
        formatNumber(trade.entryPrice),
        formatNumber(trade.exitPrice),
        formatNumber(trade.qty, 4),
        "",
        formatNumber(trade.pnl),
        trade.fundingTotal === null ? "" : formatNumber(trade.fundingTotal),
      ]),
    )
  }
  return `${lines.join("\n")}\n`
}
