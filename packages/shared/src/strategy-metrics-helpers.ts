import { timeframeMs } from './candle-helpers.js'

import { type PineEquityPoint } from './pine-equity-point.interface.js'

import { type PineRunResult } from './pine-run-result.interface.js'

import { type PineTradeView } from './pine-trade-view.interface.js'

import { mean, sum } from './stats.js'

import { type StrategyMetricsInput } from './strategy-metrics-input.interface.js'

import { type StrategyMetrics } from './strategy-metrics.interface.js'

import { type StrategySideMetrics } from './strategy-side-metrics.interface.js'

import { sternTradeFactor } from './stern-trade-factor.js'

// The symbols this app trades run around the clock, so a calendar year
// of bars is the annualisation basis (the same 365.25-day year the
// results pipeline uses for its per-month rates).
const MS_PER_YEAR = 365.25 * 86_400_000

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

// The compound annual growth of the equity curve over its own time
// span (365-day year): the growth figure inside Calmar, and the
// tester's CAGR in its own right.
function equityCagr(
  equity: ReadonlyArray<{ readonly timeMs: number; readonly equity: number }>,
): number | undefined {
  if (equity.length < 2) {
    return undefined
  }
  const first = equity[0] as { readonly timeMs: number; readonly equity: number }
  const last = equity[equity.length - 1] as { readonly timeMs: number; readonly equity: number }
  const days = (last.timeMs - first.timeMs) / 86_400_000
  if (days <= 0 || first.equity <= 0 || last.equity <= 0) {
    return undefined
  }
  return (last.equity / first.equity) ** (365 / days) - 1
}

// Calmar as the research programme computes it: the compound annual
// growth of the equity curve over its own time span (365-day year),
// divided by the maximum drawdown as a fraction of the peak. The
// programme's pair gate substitutes 999 when a book has no drawdown;
// the tester instead reports the score as unavailable, like every
// other figure here that the data cannot carry.
function equityCalmar(
  equity: ReadonlyArray<{ readonly timeMs: number; readonly equity: number }>,
  drawdown: Drawdown | undefined,
): number | undefined {
  if (drawdown === undefined) {
    return undefined
  }
  const drawdownFraction = (drawdown.pct ?? 0) / 100
  if (drawdownFraction <= 0) {
    return undefined
  }
  const cagr = equityCagr(equity)
  return cagr === undefined ? undefined : cagr / drawdownFraction
}

// STERN, ported from the canonical signed definition in Simon's
// MuZero project (src/metrics/stern.py, "Survival-Adjusted Return
// Metric"): a -100..100 score combining CAGR over downside deviation,
// a survival penalty for drawdown depth and ulcer index, and a
// confidence term that grows with the length of the return stream.
// The sign carries the verdict, because a scale that parks every
// failure at 0 cannot rank failures against each other: losing runs
// score below zero in proportion to their worst drawdown, and ruin
// or corrupt data scores the floor. Every reference parameter keeps
// its default (mdd_ref 0.10, ui_ref 0.04, lambda 1.0, MAR 0).
//
// Which stream the score reads is a definition choice, and DaChart
// has measured three of them head to head (2027-01-02): the original
// trade-count port (computeSternScore), a calendar-span reading of
// the trade list (computeSternScoreByDates) and the daily equity
// path over the run's evaluation window (computeSternScoreByWindow).
// The window reading is the standard — it is the one
// computeStrategyMetrics reports, so the tester, the optimiser and
// the walk-forward scoring all select by it — because it is the
// only one whose annualisation no run can distort through its trade
// frequency, its booking style or two stray timestamps, and the
// only one that reads the account path that actually happened: the
// trade-stream readings compound trade returns on fixed start
// capital, a third, fictitious equity curve that scored a grown
// account at -30.19 in the head-to-head measurement while the
// window reading of the same run read +0.16. The two trade-stream
// readings stay in the codebase as labelled comparison arms;
// nothing in the product reads them. Below the full-weight count
// of 20 periods the finished score is scaled by the count factor
// (stern-trade-factor.ts) instead of being parked at 0, so a thin
// run keeps a shrunk version of its verdict; in the standard
// reading the periods are the window's days. 0 remains only where
// no score exists at all, never a fallback to another metric.
const STERN_MDD_REF = 0.1

const STERN_UI_REF = 0.04

const STERN_LAMBDA = 1.0

const STERN_MAR = 0.0

const STERN_PERIODS_PER_YEAR = 365

const STERN_MIN_TRADES = 20

/**
 * The STERN computation over a return stream, parameterised only by
 * its time basis: the span in years the stream is annualised over,
 * and the periods per year the downside deviation is scaled by. All
 * three readings share this body so they can never drift apart in
 * any other component — downside shape, survival penalty, ulcer
 * index, confidence term, log transform and the signed negative
 * branch are the same code, and the only difference between the
 * readings is the stream and the basis the caller passes in.
 */
function sternFromReturns(
  returns: readonly number[],
  years: number,
  periodsPerYear: number,
): number {
  const n = returns.length
  const downsideSquares = returns.map((value) => Math.min(value - STERN_MAR, 0) ** 2)
  const sigmaDownside = Math.sqrt(sum(downsideSquares) / n) * Math.sqrt(periodsPerYear)
  if (sigmaDownside < 1e-8) {
    return 0
  }
  // A single period that wipes out the capital is the worst outcome
  // the scale can express, so ruin sits at the floor rather than
  // outside the scale.
  if (returns.some((value) => 1 + value <= 0)) {
    return -100
  }
  let equity = 1
  let peak = Number.NEGATIVE_INFINITY
  let maxDrawdown = 0
  let drawdownSquares = 0
  for (const value of returns) {
    equity *= 1 + value
    if (equity > peak) {
      peak = equity
    }
    const drawdown = equity / peak - 1
    if (-drawdown > maxDrawdown) {
      maxDrawdown = -drawdown
    }
    drawdownSquares += drawdown ** 2
  }
  const confidence = 1 / (1 + Math.exp(-0.1 * (n - STERN_MIN_TRADES)))
  const totalEquity = Math.exp(sum(returns.map((value) => Math.log1p(value))))
  const cagr = years > 0 ? totalEquity ** (1 / years) - 1 : 0
  if (cagr <= 0) {
    // A losing run still gets ranked: by its worst drawdown against
    // the reference depth, tempered by confidence so a thin sample
    // cannot reach the floor on a fluke. The trade-count factor then
    // shrinks the result toward 0 below the full-weight count, the
    // same rule the positive branch applies.
    return (
      Math.min(Math.max(-(maxDrawdown / STERN_MDD_REF) * confidence * 20, -100), 0) *
      sternTradeFactor(n)
    )
  }
  const ulcerIndex = Math.sqrt(drawdownSquares / n)
  const survivalPenalty =
    1 + maxDrawdown / STERN_MDD_REF + STERN_LAMBDA * (ulcerIndex / STERN_UI_REF)
  const rawScore = (cagr / sigmaDownside) * (1 / survivalPenalty) * confidence
  if (!Number.isFinite(rawScore) || rawScore <= 0) {
    return 0
  }
  return Math.min(Math.max(Math.log10(rawScore + 1) * 20, 0), 100) * sternTradeFactor(n)
}

export function computeSternScore(
  pnls: readonly number[],
  riskCapital: number | undefined,
): number {
  const n = pnls.length
  if (n < 2 || riskCapital === undefined || !(riskCapital > 0)) {
    return 0
  }
  const returns = pnls.map((pnl) => pnl / riskCapital)
  // Corrupt data is a failed run, not an unscored one: the floor keeps
  // a broken stream from masquerading as a neutral 0 in any ranking.
  if (!returns.every((value) => Number.isFinite(value))) {
    return -100
  }
  // The time basis of this arm is the trade count itself: every
  // trade counts as one of the 365 periods of a year, however the
  // trades actually fell on the calendar. That is the canonical
  // definition the score was ported from. Since 2027-01-02 it is a
  // labelled comparison arm, not the standard: the window reading
  // below is what the product selects by.
  return sternFromReturns(returns, n / STERN_PERIODS_PER_YEAR, STERN_PERIODS_PER_YEAR)
}

/**
 * STERN on a calendar time basis — a labelled comparison arm, NOT
 * the standard: nothing in the tester or the optimiser reads this
 * function since 2027-01-02, when the window reading below became
 * the standard. Every component is the shared computation (both
 * delegate to sternFromReturns); the only difference is where the
 * time basis comes from. Here the years are the trade list's real
 * calendar span — earliest entry to latest exit — and the downside
 * deviation is annualised with the periods per year that span
 * actually held (n / years), so two runs over the same stretch of
 * calendar with different trade counts annualise to the same year
 * instead of to different ones.
 *
 * The year is MS_PER_YEAR (365.25 days), this module's declared
 * annualisation basis (see the constant at the top of the file and
 * equityRatios); the 365-day year inside equityCagr is the research
 * programme's Calmar convention, a separate named choice that this
 * arm does not borrow. A trade list whose span cannot be
 * established — a missing or non-finite entry/exit time, or a span
 * of zero — is unscored (0), exactly like the count arm's thin-data
 * cases: the arm never falls back to another basis, because a
 * silent fallback would read as a date-based score while being the
 * thing it exists to be compared against.
 */
export function computeSternScoreByDates(
  trades: readonly PineTradeView[],
  riskCapital: number | undefined,
): number {
  const n = trades.length
  if (n < 2 || riskCapital === undefined || !(riskCapital > 0)) {
    return 0
  }
  const returns = trades.map((trade) => trade.pnl / riskCapital)
  // Corrupt data is a failed run, not an unscored one — the same
  // rule, and the same precedence, as the count arm.
  if (!returns.every((value) => Number.isFinite(value))) {
    return -100
  }
  let firstEntryMs = Number.POSITIVE_INFINITY
  let lastExitMs = Number.NEGATIVE_INFINITY
  for (const trade of trades) {
    if (!Number.isFinite(trade.entryTimeMs) || !Number.isFinite(trade.exitTimeMs)) {
      return 0
    }
    if (trade.entryTimeMs < firstEntryMs) {
      firstEntryMs = trade.entryTimeMs
    }
    if (trade.exitTimeMs > lastExitMs) {
      lastExitMs = trade.exitTimeMs
    }
  }
  const spanMs = lastExitMs - firstEntryMs
  if (!(spanMs > 0)) {
    return 0
  }
  const years = spanMs / MS_PER_YEAR
  return sternFromReturns(returns, years, n / years)
}

const STERN_WINDOW_DAYS_PER_YEAR = 365.25

const MS_PER_DAY = 86_400_000

/**
 * STERN on a fixed-window daily-equity basis — since 2027-01-02
 * the standard reading: computeStrategyMetrics reports this
 * function as the run's STERN score, so the tester display, the
 * optimiser objective and the walk-forward scoring all select by
 * it. Where the date arm above still reads the trade list (its
 * years are the span the trades happened to cover, earliest entry
 * to latest exit, so every run brings its own denominator), this
 * reading reads the run's equity curve over the whole evaluation window —
 * first bar to last bar — and every candidate scored over the same
 * window shares the same denominator, so no run can look better
 * merely because its trades started late or ended early.
 *
 * The curve is aggregated to UTC calendar days, one value per day
 * (the day's last equity); the window's opening equity is the base
 * point, so every calendar day the window touches contributes
 * exactly one return and the series compounds exactly from the
 * window's start equity to its end equity. Days with no position
 * contribute their flat equity — a 0% day — through the curve
 * itself, so idle time inside the window dilutes the annualised
 * growth instead of vanishing from the reading the way it does in
 * a trade list. The daily returns go through the same
 * sternFromReturns core with 365.25 periods per year and
 * years = days / 365.25, which makes the downside deviation a
 * property of the real day-by-day equity path — clustered,
 * overlapping and flat days included — rather than of a trade
 * stream rescaled as if the trades were evenly spread periods.
 * The negative branch is the core's own, identical to both other
 * readings: it carries no time basis in any of them.
 *
 * Degenerate windows are unscored (0), never a silent fallback to
 * another basis: fewer than two points, a window touching fewer
 * than two calendar days, a non-finite timestamp (the window
 * cannot be established), or an opening equity that is not
 * positive (no base to form returns against). Corrupt values keep
 * the house rule of the other two arms: a non-finite equity is a
 * failed run (−100), and a day that wipes the equity out is ruin
 * (−100 through the core), not a thin-data 0.
 */
export function computeSternScoreByWindow(equity: readonly PineEquityPoint[]): number {
  if (equity.length < 2) {
    return 0
  }
  // Corrupt data is a failed run, not an unscored one — the same
  // rule, and the same precedence, as the count arm.
  if (!equity.every((point) => Number.isFinite(point.equity))) {
    return -100
  }
  if (!equity.every((point) => Number.isFinite(point.timeMs))) {
    return 0
  }
  const opening = equity[0] as PineEquityPoint
  if (!(opening.equity > 0)) {
    return 0
  }
  // The day's last equity wins; the curve arrives in run order, so
  // a plain overwrite per UTC day is the aggregation.
  const dayEnds = new Map<number, number>()
  for (const point of equity) {
    dayEnds.set(Math.floor(point.timeMs / MS_PER_DAY), point.equity)
  }
  if (dayEnds.size < 2) {
    return 0
  }
  const days = [...dayEnds.keys()].sort((a, b) => a - b)
  const returns: number[] = []
  let previous = opening.equity
  for (const day of days) {
    const dayEnd = dayEnds.get(day) as number
    returns.push(dayEnd / previous - 1)
    previous = dayEnd
    // A day that ends at or below zero ends the series: the return
    // into it is the ruin the core floors at −100, and no return
    // past it can be formed against a non-positive base.
    if (!(dayEnd > 0)) {
      break
    }
  }
  // The series can only come up short of the day count through the
  // ruin break above, and a lone ruin return is the core's −100,
  // not a thin-data case — the window itself was long enough.
  return sternFromReturns(
    returns,
    returns.length / STERN_WINDOW_DAYS_PER_YEAR,
    STERN_WINDOW_DAYS_PER_YEAR,
  )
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

// The engine divides gross profit by gross loss, so a run without losers
// reports Infinity or NaN; neither may reach the display, which renders an
// absent factor as "—", the same as a drawdown-free Calmar.
function profitFactor(
  engineValue: number | undefined,
  grossProfit: number,
  grossLoss: number,
): number | undefined {
  if (engineValue !== undefined && Number.isFinite(engineValue)) return engineValue
  return grossLoss < 0 ? grossProfit / Math.abs(grossLoss) : undefined
}

// One side's trade-based figures, from its own closed trades only.
// The engine summary is an aggregate over both sides, so no summary
// figure can win here the way it does for the combined metrics.
function sideStats(trades: readonly PineTradeView[]): StrategySideMetrics {
  const pnls = trades.map((trade) => trade.pnl)
  const winners = pnls.filter((pnl) => pnl > 0)
  const losers = pnls.filter((pnl) => pnl < 0)
  const grossProfit = sum(winners)
  const grossLoss = sum(losers)
  const netProfit = sum(pnls)
  return {
    netProfit,
    grossProfit,
    grossLoss,
    profitFactor: profitFactor(undefined, grossProfit, grossLoss),
    totalTrades: trades.length,
    percentProfitable: trades.length > 0 ? (winners.length / trades.length) * 100 : undefined,
    winningTrades: winners.length,
    losingTrades: losers.length,
    avgTrade: trades.length > 0 ? netProfit / trades.length : undefined,
    avgWinningTrade: mean(winners),
    avgLosingTrade: mean(losers),
    largestWinningTrade: winners.length > 0 ? Math.max(...winners) : undefined,
    largestLosingTrade: losers.length > 0 ? Math.min(...losers) : undefined,
    avgBarsInTrade: avgBars(trades),
  }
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
  const netProfitPct =
    startingEquity !== undefined && startingEquity !== 0
      ? (netProfit / startingEquity) * 100
      : undefined
  const avgWinningTrade = mean(winners)
  const avgLosingTrade = mean(losers)
  const cagr = equityCagr(result.equity)
  const buyAndHoldReturnPct =
    firstClose !== undefined && lastClose !== undefined && firstClose !== 0
      ? (lastClose / firstClose - 1) * 100
      : undefined
  const buyAndHoldProfit =
    startingEquity !== undefined && buyAndHoldReturnPct !== undefined
      ? (startingEquity * buyAndHoldReturnPct) / 100
      : undefined
  return {
    netProfit,
    netProfitPct,
    grossProfit,
    grossLoss,
    profitFactor: profitFactor(summary?.profitFactor, grossProfit, grossLoss),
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
    avgWinningTrade,
    avgLosingTrade,
    avgWinLossRatio:
      avgWinningTrade !== undefined && avgLosingTrade !== undefined && avgLosingTrade !== 0
        ? avgWinningTrade / Math.abs(avgLosingTrade)
        : undefined,
    largestWinningTrade: winners.length > 0 ? Math.max(...winners) : undefined,
    largestLosingTrade: losers.length > 0 ? Math.min(...losers) : undefined,
    avgBarsInTrade: avgBars(trades),
    avgBarsInWinningTrades: avgBars(trades.filter((trade) => trade.pnl > 0)),
    avgBarsInLosingTrades: avgBars(trades.filter((trade) => trade.pnl < 0)),
    long: sideStats(trades.filter((trade) => trade.direction === 'long')),
    short: sideStats(trades.filter((trade) => trade.direction === 'short')),
    sharpeRatio: ratios.sharpe,
    sortinoRatio: ratios.sortino,
    ratiosAnnualised: ratios.annualised,
    calmarRatio: equityCalmar(result.equity, drawdown),
    sternScore: computeSternScoreByWindow(equity),
    cagrPct: cagr === undefined ? undefined : cagr * 100,
    buyAndHoldReturnPct,
    buyAndHoldProfit,
    outperformancePct:
      netProfitPct !== undefined && buyAndHoldReturnPct !== undefined
        ? netProfitPct - buyAndHoldReturnPct
        : undefined,
    outperformanceProfit: buyAndHoldProfit === undefined ? undefined : netProfit - buyAndHoldProfit,
  }
}
