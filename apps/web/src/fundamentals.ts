import { type StockFundamentalsResponse } from "@dachart/shared/stock-fundamentals-response.js"
import type { CandleSource } from "@dachart/shared/candle.js"
import { formatDate, formatNumber } from "./i18n"

// The block exists only for Yahoo-served symbols: a crypto source
// has no fundamentals to show, and rendering an empty card would
// leave the user guessing whether the data failed to load.
export function fundamentalsApplies(source: CandleSource | undefined): boolean {
  return source === "yahoo"
}

export type FundamentalsRowKey =
  "marketCap" | "trailingPe" | "epsTtm" | "dividendYield" | "range52Week" | "nextEarnings"

export interface FundamentalsRow {
  readonly key: FundamentalsRowKey
  /** The formatted value, or undefined when the source named none (the row renders a dash). */
  readonly value: string | undefined
}

function twoDecimals(value: number): string {
  return formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function price(value: number): string {
  return formatNumber(value, {
    minimumFractionDigits: 2,
    maximumFractionDigits: value < 10 ? 4 : 2,
  })
}

function earningsDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number)
  if (year === undefined || month === undefined || day === undefined) {
    return isoDate
  }
  return formatDate(new Date(Date.UTC(year, month - 1, day)), {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })
}

export function buildFundamentalsRows(data: StockFundamentalsResponse): readonly FundamentalsRow[] {
  return [
    {
      key: "marketCap",
      value:
        data.marketCap === null
          ? undefined
          : formatNumber(data.marketCap, { notation: "compact", maximumFractionDigits: 2 }),
    },
    {
      key: "trailingPe",
      value: data.trailingPe === null ? undefined : twoDecimals(data.trailingPe),
    },
    {
      key: "epsTtm",
      value: data.epsTtm === null ? undefined : twoDecimals(data.epsTtm),
    },
    {
      key: "dividendYield",
      value: data.dividendYield === null ? undefined : `${twoDecimals(data.dividendYield * 100)}%`,
    },
    {
      key: "range52Week",
      value:
        data.fiftyTwoWeekLow === null || data.fiftyTwoWeekHigh === null
          ? undefined
          : `${price(data.fiftyTwoWeekLow)} – ${price(data.fiftyTwoWeekHigh)}`,
    },
    {
      key: "nextEarnings",
      value: data.nextEarningsDate === null ? undefined : earningsDate(data.nextEarningsDate),
    },
  ]
}

/**
 * Where the latest price sits inside the 52-week range, 0 at the low
 * and 1 at the high -- the position of the marker on the range bar.
 * Undefined when any of the three values is missing or the range is
 * degenerate, in which case no bar is drawn.
 */
export function rangePosition(data: StockFundamentalsResponse): number | undefined {
  const { price: latest, fiftyTwoWeekLow: low, fiftyTwoWeekHigh: high } = data
  if (latest === null || low === null || high === null || high <= low) {
    return undefined
  }
  return Math.min(1, Math.max(0, (latest - low) / (high - low)))
}
