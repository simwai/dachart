// The stock score engine: pure functions from the source's reported
// ratios to per-check results, dimension ratios and one aggregate
// line. The design follows the SPEC (your_files/dachart-stock-score):
// five fundamental dimensions of binary checks with absolute bands
// (Yahoo carries no peer averages, so no check pretends to be
// relative), a missing input shrinks the denominator instead of
// failing, the analyst consensus is displayed but never scored, and
// the simplified DCF stands beside the score with its assumptions in
// a named config object -- it is never counted into the total and
// never called a fair value.

import { type AnalystConsensusLabel } from './analyst-consensus-label.type.js'
import { type StockScoreDimensionKey } from './stock-score-dimension-key.type.js'
import { type StockScoreValueFormat } from './stock-score-value-format.type.js'
import { type AnalystConsensusResult } from './analyst-consensus-result.interface.js'
import { type ModelValueResult } from './model-value-result.interface.js'
import { type StockScoreCheckResult } from './stock-score-check-result.interface.js'
import { type StockScoreDimensionResult } from './stock-score-dimension-result.interface.js'
import { type StockScoreInputs } from './stock-score-inputs.interface.js'
import { type StockScoreResult } from './stock-score-result.interface.js'
import { type StockScoreComputation } from './stock-score-computation.interface.js'

/** The opinion count below which the consensus is too thin to show. */
export const ANALYST_MIN_OPINIONS = 5

/**
 * The DCF constants. The panel prints its assumption line from this
 * same object, so the wording can never drift from the calculation.
 */
export const MODEL_VALUE_ASSUMPTIONS = {
  years: 10,
  discountRate: 0.09,
  terminalGrowth: 0.025,
  growthFloor: -0.05,
  growthCap: 0.1,
} as const

interface CheckOutcome {
  readonly value: number
  readonly reference?: number
  readonly referenceFormat?: StockScoreValueFormat
}

interface CheckDefinition {
  readonly key: string
  readonly format: StockScoreValueFormat
  /** The printed numbers, or undefined when the check cannot run. */
  readonly outcome: (inputs: StockScoreInputs) => CheckOutcome | undefined
  readonly passes: (outcome: CheckOutcome) => boolean
}

function check(
  key: string,
  format: StockScoreValueFormat,
  outcome: (inputs: StockScoreInputs) => CheckOutcome | undefined,
  passes: (outcome: CheckOutcome) => boolean,
): CheckDefinition {
  return { key, format, outcome, passes }
}

/** A single positive input value, or undefined when it is missing or meaningless. */
function positive(value: number | null): CheckOutcome | undefined {
  return value !== null && value > 0 ? { value } : undefined
}

function present(value: number | null): CheckOutcome | undefined {
  return value !== null ? { value } : undefined
}

const VALUATION_CHECKS: readonly CheckDefinition[] = [
  // A non-positive P/E carries no valuation information (the company
  // has no earnings to price), so the check does not run -- the same
  // treatment the SPEC gives the exploded PEG band.
  check(
    'peTrailing',
    'multiple',
    (i) => positive(i.trailingPe),
    (o) => o.value < 20,
  ),
  check(
    'peForward',
    'multiple',
    (i) => positive(i.forwardPe),
    (o) => o.value < 20,
  ),
  // PEG is only meaningful inside a sane band; outside it the check
  // is "no data", never a fail (NESN.SW reports 34.68).
  check(
    'peg',
    'multiple',
    (i) =>
      i.pegRatio !== null && i.pegRatio > 0 && i.pegRatio <= 5 ? { value: i.pegRatio } : undefined,
    (o) => o.value <= 1,
  ),
  check(
    'priceToSales',
    'multiple',
    (i) => positive(i.priceToSales),
    (o) => o.value < 3,
  ),
  check(
    'evEbitda',
    'multiple',
    (i) => positive(i.enterpriseToEbitda),
    (o) => o.value < 12,
  ),
  check(
    'priceToBook',
    'multiple',
    (i) => positive(i.priceToBook),
    (o) => o.value < 3,
  ),
]

const GROWTH_CHECKS: readonly CheckDefinition[] = [
  check(
    'revenueGrowthPositive',
    'percentSigned',
    (i) => present(i.revenueGrowth),
    (o) => o.value > 0,
  ),
  check(
    'revenueGrowthStrong',
    'percentSigned',
    (i) => present(i.revenueGrowth),
    (o) => o.value > 0.1,
  ),
  check(
    'earningsGrowthPositive',
    'percentSigned',
    (i) => present(i.earningsGrowth),
    (o) => o.value > 0,
  ),
  check(
    'earningsGrowthStrong',
    'percentSigned',
    (i) => present(i.earningsGrowth),
    (o) => o.value > 0.1,
  ),
  check(
    'forwardEpsGrowth',
    'perShare',
    (i) =>
      i.epsForward !== null && i.epsTtm !== null
        ? { value: i.epsForward, reference: i.epsTtm, referenceFormat: 'perShare' }
        : undefined,
    (o) => o.reference !== undefined && o.value > o.reference,
  ),
  check(
    'growthConsistent',
    'percentSigned',
    (i) =>
      i.earningsGrowth !== null && i.revenueGrowth !== null
        ? { value: i.earningsGrowth, reference: i.revenueGrowth, referenceFormat: 'percentSigned' }
        : undefined,
    (o) => o.reference !== undefined && o.value > 0 === o.reference > 0,
  ),
]

const HEALTH_CHECKS: readonly CheckDefinition[] = [
  check(
    'debtToEquityLow',
    'ratio',
    (i) => present(i.debtToEquity),
    (o) => o.value < 1,
  ),
  check(
    'debtToEquityModerate',
    'ratio',
    (i) => present(i.debtToEquity),
    (o) => o.value < 2,
  ),
  check(
    'currentRatio',
    'ratio',
    (i) => present(i.currentRatio),
    (o) => o.value >= 1,
  ),
  check(
    'quickRatio',
    'ratio',
    (i) => present(i.quickRatio),
    (o) => o.value >= 0.8,
  ),
  check(
    'cashCoverage',
    'percent',
    (i) =>
      i.totalCash !== null && i.totalDebt !== null && i.totalDebt > 0
        ? { value: i.totalCash / i.totalDebt }
        : undefined,
    (o) => o.value >= 0.25,
  ),
  check(
    'fcfPositive',
    'amount',
    (i) => present(i.freeCashflow),
    (o) => o.value > 0,
  ),
]

const PROFITABILITY_CHECKS: readonly CheckDefinition[] = [
  check(
    'roeTen',
    'percent',
    (i) => present(i.returnOnEquity),
    (o) => o.value > 0.1,
  ),
  check(
    'roeTwenty',
    'percent',
    (i) => present(i.returnOnEquity),
    (o) => o.value > 0.2,
  ),
  check(
    'roa',
    'percent',
    (i) => present(i.returnOnAssets),
    (o) => o.value > 0.05,
  ),
  check(
    'operatingMargin',
    'percent',
    (i) => present(i.operatingMargins),
    (o) => o.value > 0.1,
  ),
  check(
    'netMargin',
    'percent',
    (i) => present(i.profitMargins),
    (o) => o.value > 0.1,
  ),
  check(
    'fcfMargin',
    'percent',
    (i) =>
      i.freeCashflow !== null && i.totalRevenue !== null && i.totalRevenue > 0
        ? { value: i.freeCashflow / i.totalRevenue }
        : undefined,
    (o) => o.value > 0.1,
  ),
]

const DIVIDEND_CHECKS: readonly CheckDefinition[] = [
  check(
    'yieldOne',
    'percent',
    (i) => present(i.dividendYield),
    (o) => o.value >= 0.01,
  ),
  check(
    'yieldThree',
    'percent',
    (i) => present(i.dividendYield),
    (o) => o.value >= 0.03,
  ),
  check(
    'payoutSixty',
    'percent',
    (i) => present(i.payoutRatio),
    (o) => o.value <= 0.6,
  ),
  check(
    'payoutEightyFive',
    'percent',
    (i) => present(i.payoutRatio),
    (o) => o.value <= 0.85,
  ),
  check(
    'payoutFcfCovered',
    'amount',
    (i) =>
      i.payoutRatio !== null &&
      i.epsTtm !== null &&
      i.epsTtm > 0 &&
      i.sharesOutstanding !== null &&
      i.freeCashflow !== null &&
      i.freeCashflow > 0
        ? {
            value: i.payoutRatio * i.epsTtm * i.sharesOutstanding,
            reference: i.freeCashflow,
            referenceFormat: 'amount',
          }
        : undefined,
    (o) => o.reference !== undefined && o.value <= o.reference,
  ),
  check(
    'sustainableYield',
    'percent',
    (i) =>
      i.dividendYield !== null && i.payoutRatio !== null
        ? { value: i.dividendYield, reference: i.payoutRatio, referenceFormat: 'percent' }
        : undefined,
    (o) => o.value >= 0.01 && o.reference !== undefined && o.reference <= 0.85,
  ),
]

const DIMENSION_CHECKS: Readonly<Record<StockScoreDimensionKey, readonly CheckDefinition[]>> = {
  valuation: VALUATION_CHECKS,
  growth: GROWTH_CHECKS,
  health: HEALTH_CHECKS,
  profitability: PROFITABILITY_CHECKS,
  dividend: DIVIDEND_CHECKS,
}

const DIMENSION_ORDER: readonly StockScoreDimensionKey[] = [
  'valuation',
  'growth',
  'health',
  'profitability',
  'dividend',
]

function runDimension(
  key: StockScoreDimensionKey,
  inputs: StockScoreInputs,
): StockScoreDimensionResult {
  // A non-payer's dividend dimension is a fact, not a zero: a payout
  // policy is not a quality defect, so the dimension leaves the
  // aggregate instead of dragging it (the SPEC's deliberate
  // difference from Simply Wall St's 0/6).
  if (key === 'dividend' && (inputs.dividendRate === null || inputs.dividendRate <= 0)) {
    return { key, state: 'noDividend', passed: 0, run: 0, checks: [], note: null }
  }
  const checks: StockScoreCheckResult[] = []
  for (const definition of DIMENSION_CHECKS[key]) {
    const outcome = definition.outcome(inputs)
    if (outcome === undefined) {
      continue
    }
    checks.push({
      key: definition.key,
      passed: definition.passes(outcome),
      value: outcome.value,
      format: definition.format,
      reference: outcome.reference ?? null,
      referenceFormat: outcome.referenceFormat ?? null,
    })
  }
  const note =
    key === 'health' && inputs.sector === 'Financial Services'
      ? 'financialSector'
      : key === 'profitability' &&
          inputs.returnOnEquity !== null &&
          inputs.returnOnEquity > 1 &&
          inputs.priceToBook !== null &&
          inputs.priceToBook > 20
        ? 'roeDistorted'
        : null
  return {
    key,
    state: checks.length === 0 ? 'noData' : 'scored',
    passed: checks.filter((entry) => entry.passed).length,
    run: checks.length,
    checks,
    note,
  }
}

function consensusLabel(mean: number): AnalystConsensusLabel {
  if (mean <= 1.5) {
    return 'strongBuy'
  }
  if (mean <= 2.5) {
    return 'buy'
  }
  if (mean <= 3.5) {
    return 'hold'
  }
  if (mean <= 4.5) {
    return 'underperform'
  }
  return 'sell'
}

function computeAnalyst(inputs: StockScoreInputs): AnalystConsensusResult | null {
  if (inputs.analystOpinions === null && inputs.recommendationMean === null) {
    return null
  }
  const gated = inputs.analystOpinions === null || inputs.analystOpinions < ANALYST_MIN_OPINIONS
  return {
    opinions: inputs.analystOpinions,
    gated,
    recommendationMean: inputs.recommendationMean,
    label: inputs.recommendationMean === null ? null : consensusLabel(inputs.recommendationMean),
    strongBuy: inputs.strongBuyCount,
    buy: inputs.buyCount,
    hold: inputs.holdCount,
    sell: inputs.sellCount,
    strongSell: inputs.strongSellCount,
    targetMeanPrice: inputs.targetMeanPrice,
    targetUpside:
      inputs.targetMeanPrice !== null && inputs.price !== null && inputs.price > 0
        ? inputs.targetMeanPrice / inputs.price - 1
        : null,
  }
}

function computeModelValue(inputs: StockScoreInputs): ModelValueResult | null {
  const { freeCashflow, sharesOutstanding, revenueGrowth, price } = inputs
  if (freeCashflow === null || sharesOutstanding === null || sharesOutstanding <= 0) {
    return null
  }
  const fcfPerShare = freeCashflow / sharesOutstanding
  if (fcfPerShare <= 0) {
    return {
      negativeFcf: true,
      fcfPerShare,
      growthRate: null,
      valuePerShare: null,
      difference: null,
    }
  }
  // Without a reported growth rate there is no honest proxy to cap,
  // so the element stays away rather than inventing one.
  if (revenueGrowth === null) {
    return null
  }
  const { years, discountRate, terminalGrowth, growthFloor, growthCap } = MODEL_VALUE_ASSUMPTIONS
  const growth = Math.min(growthCap, Math.max(growthFloor, revenueGrowth))
  let present = 0
  for (let year = 1; year <= years; year += 1) {
    present += (fcfPerShare * (1 + growth) ** year) / (1 + discountRate) ** year
  }
  const terminal =
    (fcfPerShare * (1 + growth) ** years * (1 + terminalGrowth)) / (discountRate - terminalGrowth)
  const valuePerShare = present + terminal / (1 + discountRate) ** years
  return {
    negativeFcf: false,
    fcfPerShare,
    growthRate: growth,
    valuePerShare,
    difference: price !== null && price > 0 ? valuePerShare / price - 1 : null,
  }
}

export function computeStockScore(inputs: StockScoreInputs): StockScoreComputation {
  const analyst = computeAnalyst(inputs)
  const modelValue = computeModelValue(inputs)
  // ETFs and funds carry no financialData module: no score block at
  // all, because a score-shaped hole is better than a fabricated one.
  if (!inputs.hasFinancialData) {
    return { score: null, analyst, modelValue }
  }
  const dimensions = DIMENSION_ORDER.map((key) => runDimension(key, inputs))
  const scored = dimensions.filter((dimension) => dimension.state === 'scored')
  const passed = scored.reduce((sum, dimension) => sum + dimension.passed, 0)
  const run = scored.reduce((sum, dimension) => sum + dimension.run, 0)
  const score: StockScoreResult | null =
    run === 0 ? null : { passed, run, index: Math.round((100 * passed) / run), dimensions }
  return { score, analyst, modelValue }
}
