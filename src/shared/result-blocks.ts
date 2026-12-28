import { timeframeMs } from "./candle.js"
import type { EquityPoint, GateVariants, ResultMetrics, ResultTrade } from "./results.js"

export interface OutlierStats {
  readonly avgR: number | undefined
  readonly avgRExTop5: number | undefined
  readonly avgRExBest: number | undefined
  readonly medianR: number | undefined
  readonly top5SharePct: number | undefined
  readonly outlierCarried: boolean
}

export interface CostFragility {
  readonly medianHoldBars: number | undefined
  readonly totalCostSharePct: number | undefined
  readonly netAvgRAt2xCosts: number | undefined
  readonly costFragile: boolean
}

export interface RunSpan {
  readonly startMs: number | undefined
  readonly endMs: number | undefined
  readonly tradesPerMonth: number | undefined
}

const MS_PER_MONTH = (365.25 / 12) * 86_400_000

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

function mean(values: readonly number[]): number | undefined {
  if (values.length === 0) {
    return undefined
  }
  return sum(values) / values.length
}

function median(values: readonly number[]): number | undefined {
  if (values.length === 0) {
    return undefined
  }
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const centre = sorted[middle]
  if (sorted.length % 2 === 1 || centre === undefined) {
    return centre
  }
  const below = sorted[middle - 1]
  return below === undefined ? centre : (below + centre) / 2
}

function rValues(trades: readonly ResultTrade[]): number[] {
  const values: number[] = []
  for (const trade of trades) {
    if (trade.rMultiple !== undefined) {
      values.push(trade.rMultiple)
    }
  }
  return values
}

// Supplied metrics win over recomputation: they are the pipeline's
// audited headline numbers, while the stored trade list can be a capped
// or partial copy. Recomputation only fills the gaps a package left.
export function resolveAvgR(
  metrics: ResultMetrics,
  trades: readonly ResultTrade[],
): number | undefined {
  return metrics.avgR ?? mean(rValues(trades))
}

export function computeOutlierStats(
  metrics: ResultMetrics,
  trades: readonly ResultTrade[],
): OutlierStats {
  const values = rValues(trades)
  const descending = [...values].sort((a, b) => b - a)
  // With five or fewer R-bearing trades the ex-top-5 remainder is empty,
  // and a mean over nothing must not be dressed up as a number.
  const avgRExTop5 =
    metrics.avgRExTop5 ?? (values.length > 5 ? mean(descending.slice(5)) : undefined)
  const avgRExBest =
    metrics.avgRExBest ?? (values.length >= 2 ? mean(descending.slice(1)) : undefined)
  const totalR = metrics.totalR ?? (values.length > 0 ? sum(values) : undefined)
  const top5SharePct =
    metrics.top5SharePct ??
    (totalR !== undefined && totalR !== 0
      ? (sum(descending.slice(0, 5)) / totalR) * 100
      : undefined)
  const avgR = metrics.avgR ?? mean(values)
  return {
    avgR,
    avgRExTop5,
    avgRExBest,
    medianR: metrics.medianR ?? median(values),
    top5SharePct,
    outlierCarried: avgR !== undefined && avgR > 0 && avgRExTop5 !== undefined && avgRExTop5 <= 0,
  }
}

export function computeCostFragility(
  metrics: ResultMetrics,
  trades: readonly ResultTrade[],
  timeframe: string,
): CostFragility {
  const barMs = timeframeMs(timeframe)
  // A hold in bars needs the bar duration; for a timeframe this app does
  // not know, a guessed duration would fabricate the number.
  const medianHoldBars =
    metrics.medianHoldBars ??
    (barMs === undefined
      ? undefined
      : median(trades.map((trade) => (trade.exitTimeMs - trade.entryTimeMs) / barMs)))
  const netAvgRAt2xCosts = metrics.netAvgRAt2xCosts
  const avgR = resolveAvgR(metrics, trades)
  return {
    medianHoldBars,
    // Per-trade costs are not stored, so neither cost figure can be
    // derived from the trade list; both stay supplied-only.
    totalCostSharePct: metrics.totalCostSharePct,
    netAvgRAt2xCosts,
    costFragile:
      avgR !== undefined && avgR > 0 && netAvgRAt2xCosts !== undefined && netAvgRAt2xCosts <= 0,
  }
}

export function computeRunSpan(
  trades: readonly ResultTrade[],
  equityCurve: readonly EquityPoint[],
): RunSpan {
  let startMs: number | undefined
  let endMs: number | undefined
  const visit = (timeMs: number): void => {
    if (startMs === undefined || timeMs < startMs) {
      startMs = timeMs
    }
    if (endMs === undefined || timeMs > endMs) {
      endMs = timeMs
    }
  }
  for (const trade of trades) {
    visit(trade.entryTimeMs)
    visit(trade.exitTimeMs)
  }
  for (const point of equityCurve) {
    visit(point.timeMs)
  }
  const tradesPerMonth =
    trades.length >= 2 && startMs !== undefined && endMs !== undefined && endMs > startMs
      ? trades.length / ((endMs - startMs) / MS_PER_MONTH)
      : undefined
  return { startMs, endMs, tradesPerMonth }
}

export function resolveGateVariants(metrics: ResultMetrics): GateVariants | undefined {
  const variants = metrics.gateVariants
  if (
    variants === undefined ||
    (variants.ungated === undefined &&
      variants.foldGated === undefined &&
      variants.pairGated === undefined &&
      variants.bothGated === undefined)
  ) {
    return undefined
  }
  return variants
}
