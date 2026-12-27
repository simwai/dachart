import { timeframeMs } from "./candle.js"
import type { PineCandle, PineRunResult, PineTradeView } from "./pine.js"

export interface StrategyMetrics {
  readonly netProfit: number
  readonly netProfitPct: number | undefined
  readonly grossProfit: number
  /** Signed: the sum of losing P&L, so zero or negative. */
  readonly grossLoss: number
  readonly profitFactor: number | undefined
  readonly maxDrawdown: number | undefined
  readonly maxDrawdownPct: number | undefined
  readonly totalTrades: number
  readonly percentProfitable: number | undefined
  readonly winningTrades: number
  readonly losingTrades: number
  readonly avgTrade: number | undefined
  readonly avgWinningTrade: number | undefined
  readonly avgLosingTrade: number | undefined
  readonly largestWinningTrade: number | undefined
  readonly largestLosingTrade: number | undefined
  readonly avgBarsInTrade: number | undefined
  readonly sharpeRatio: number | undefined
  readonly sortinoRatio: number | undefined
  /** False when the timeframe is unknown and the ratios are per-bar. */
  readonly ratiosAnnualised: boolean
  readonly buyAndHoldReturnPct: number | undefined
}

export interface StrategyMetricsInput {
  /** App timeframe spelling ("1h", "4h", ...); absent = ratios stay per-bar. */
  readonly timeframe?: string | undefined
  /** The bars the run executed on; absent = no Buy & Hold figure. */
  readonly candles?: readonly PineCandle[] | undefined
}

// The symbols this app trades run around the clock, so a calendar year
// of bars is the annualisation basis (the same 365.25-day year the
// results pipeline uses for its per-month rates).
const MS_PER_YEAR = 365.25 * 86_400_000

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

function mean(values: readonly number[]): number | undefined {
  if (values.length === 0) {
    return undefined
  }
  return sum(values) / values.length
}

function sampleStd(values: readonly number[], centre: number): number | undefined {
  if (values.length < 2) {
    return undefined
  }
  const squares = values.map((value) => (value - centre) ** 2)
  return Math.sqrt(sum(squares) / (values.length - 1))
}

interface Drawdown {
  readonly absolute: number
  readonly pct: number | undefined
}

function equityDrawdown(equity: readonly number[]): Drawdown | undefined {
  if (equity.length === 0) {
    return undefined
  }
  let peak = equity[0] as number
  let worst = 0
  let worstPct = 0
  for (const value of equity) {
    if (value > peak) {
      peak = value
    }
    const drop = peak - value
    if (drop > worst) {
      worst = drop
    }
    if (peak > 0 && drop / peak > worstPct) {
      worstPct = drop / peak
    }
  }
  return { absolute: worst, pct: equity.length > 0 ? worstPct * 100 : undefined }
}

interface Ratios {
  readonly sharpe: number | undefined
  readonly sortino: number | undefined
  readonly annualised: boolean
}

function equityRatios(equity: readonly number[], timeframe: string | undefined): Ratios {
  const barMs = timeframe === undefined ? undefined : timeframeMs(timeframe)
  const factor = barMs === undefined ? 1 : Math.sqrt(MS_PER_YEAR / barMs)
  const returns: number[] = []
  for (let i = 1; i < equity.length; i += 1) {
    const prev = equity[i - 1] as number
    const current = equity[i] as number
    // A zero or negative equity base makes the bar's return meaningless;
    // skipping it keeps one blown-up bar from poisoning both ratios.
    if (prev > 0) {
      returns.push(current / prev - 1)
    }
  }
  const centre = mean(returns)
  if (centre === undefined) {
    return { sharpe: undefined, sortino: undefined, annualised: barMs !== undefined }
  }
  const std = sampleStd(returns, centre)
  const sharpe = std !== undefined && std > 0 ? (centre / std) * factor : undefined
  const losses = returns.filter((value) => value < 0)
  const lossCentre = mean(losses)
  const downside = lossCentre === undefined ? undefined : sampleStd(losses, lossCentre)
  const sortino = downside !== undefined && downside > 0 ? (centre / downside) * factor : undefined
  return { sharpe, sortino, annualised: barMs !== undefined }
}

function avgBars(trades: readonly PineTradeView[]): number | undefined {
  const spans: number[] = []
  for (const trade of trades) {
    if (trade.entryBarIndex !== undefined && trade.exitBarIndex !== undefined) {
      spans.push(trade.exitBarIndex - trade.entryBarIndex)
    }
  }
  return mean(spans)
}

// The engine's summary is the run's own audited headline, so its figures
// win where it carries them; the trade list and equity curve only fill
// the fields the summary leaves out.
export function computeStrategyMetrics(
  result: PineRunResult,
  input: StrategyMetricsInput = {},
): StrategyMetrics {
  const { trades, equity, summary } = result
  const pnls = trades.map((trade) => trade.pnl)
  const winners = pnls.filter((pnl) => pnl > 0)
  const losers = pnls.filter((pnl) => pnl < 0)
  const grossProfit = sum(winners)
  const grossLoss = sum(losers)
  const netProfit = summary?.netProfit ?? sum(pnls)
  const totalTrades = summary?.closedTrades ?? trades.length
  const equityValues = equity.map((point) => point.equity)
  const startingEquity = equityValues[0]
  const drawdown = equityDrawdown(equityValues)
  const ratios = equityRatios(equityValues, input.timeframe)
  const firstClose = input.candles?.[0]?.close
  const lastClose = input.candles?.[input.candles.length - 1]?.close
  return {
    netProfit,
    netProfitPct:
      startingEquity !== undefined && startingEquity !== 0
        ? (netProfit / startingEquity) * 100
        : undefined,
    grossProfit,
    grossLoss,
    profitFactor:
      summary?.profitFactor ?? (grossLoss < 0 ? grossProfit / Math.abs(grossLoss) : undefined),
    maxDrawdown: summary?.maxDrawdown ?? drawdown?.absolute,
    maxDrawdownPct: drawdown?.pct,
    totalTrades,
    percentProfitable:
      summary?.percentProfitable ??
      summary?.winRate ??
      (totalTrades > 0 ? (winners.length / totalTrades) * 100 : undefined),
    winningTrades: winners.length,
    losingTrades: losers.length,
    avgTrade: totalTrades > 0 ? netProfit / totalTrades : undefined,
    avgWinningTrade: mean(winners),
    avgLosingTrade: mean(losers),
    largestWinningTrade: winners.length > 0 ? Math.max(...winners) : undefined,
    largestLosingTrade: losers.length > 0 ? Math.min(...losers) : undefined,
    avgBarsInTrade: avgBars(trades),
    sharpeRatio: ratios.sharpe,
    sortinoRatio: ratios.sortino,
    ratiosAnnualised: ratios.annualised,
    buyAndHoldReturnPct:
      firstClose !== undefined && lastClose !== undefined && firstClose !== 0
        ? (lastClose / firstClose - 1) * 100
        : undefined,
  }
}
