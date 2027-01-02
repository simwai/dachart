import { createSeededRng } from './create-seeded-rng.js'

import { type MonteCarloBandPoint } from './monte-carlo-band-point.interface.js'

import { type MonteCarloInput } from './monte-carlo-input.interface.js'

import { type MonteCarloResult } from './monte-carlo-result.interface.js'

// The fan chart never needs one band point per trade: past a few
// hundred trades the eye reads sampled steps just as well, and
// the per-step percentile sort stays bounded no matter how long
// the trade list grows.
const MAX_BAND_STEPS = 120

/**
 * One percentile of an ascending-sorted series, by linear
 * interpolation between the two nearest ranks (the type-7
 * reading the research layer uses), so a median of an even count
 * is the mean of the middle pair rather than one of them.
 */
export function percentileOfSorted(sorted: readonly number[], percentile: number): number {
  if (sorted.length === 0) {
    return 0
  }
  if (sorted.length === 1) {
    return sorted[0] ?? 0
  }
  const rank = (percentile / 100) * (sorted.length - 1)
  const lower = Math.floor(rank)
  const upper = Math.min(lower + 1, sorted.length - 1)
  const weight = rank - lower
  return (sorted[lower] ?? 0) * (1 - weight) + (sorted[upper] ?? 0) * weight
}

function bandSteps(trades: number): number[] {
  const steps: number[] = [0]
  for (let index = 1; index <= MAX_BAND_STEPS; index += 1) {
    const step = Math.round((index * trades) / MAX_BAND_STEPS)
    if (step > (steps[steps.length - 1] ?? 0)) {
      steps.push(step)
    }
  }
  if (steps[steps.length - 1] !== trades) {
    steps.push(trades)
  }
  return steps
}

/**
 * Reshuffle a finished run's closed trades and replay the equity
 * path for each ordering, the Monte Carlo risk layer of research
 * job 445 carried into the tester. The simulation sees only the
 * trades that actually happened: it models what a different
 * order (permutation) or a resampled set (bootstrap) of the same
 * trades would have done to the account — no new market data, no
 * forecast. Absent when there is nothing honest to simulate: no
 * trades, no paths, or a starting equity that is not positive.
 *
 * The work runs over plain Float64Arrays snapshotted from the
 * input, never over the caller's reactive objects: paths × trades
 * multiply-adds is the whole cost, and no step re-reads the trade
 * list. Equity floors at zero — an account that is gone stays
 * gone instead of compounding a negative balance back to life.
 */
export function runMonteCarlo(input: MonteCarloInput): MonteCarloResult | undefined {
  const trades = input.returns.length
  if (trades === 0 || input.paths < 1 || !(input.startEquity > 0)) {
    return undefined
  }
  const fractions = Float64Array.from(input.returns)
  const steps = bandSteps(trades)
  const sampleCount = steps.length
  const bandValues = new Float64Array(input.paths * sampleCount)
  const finals = new Float64Array(input.paths)
  const maxDrawdowns = new Float64Array(input.paths)
  const ruinFloor = input.startEquity * (1 - input.ruinDrawdownPct / 100)
  const rng = createSeededRng(input.seed)
  const order = new Int32Array(trades)
  let ruinCount = 0

  for (let path = 0; path < input.paths; path += 1) {
    for (let index = 0; index < trades; index += 1) {
      order[index] = index
    }
    if (input.method === 'permutation') {
      // Fisher–Yates over the recorded indices: every trade keeps
      // its own fraction, only the sequence changes.
      for (let index = trades - 1; index > 0; index -= 1) {
        const swap = rng.nextInt(index + 1)
        const held = order[index] ?? 0
        order[index] = order[swap] ?? 0
        order[swap] = held
      }
    } else {
      // Drawn with replacement: the set itself is resampled, so a
      // bad trade can land twice and a good one not at all.
      for (let index = 0; index < trades; index += 1) {
        order[index] = rng.nextInt(trades)
      }
    }
    let equity = input.startEquity
    let peak = input.startEquity
    let maxDrawdown = 0
    let ruined = equity <= ruinFloor
    bandValues[path * sampleCount] = equity
    let sample = 1
    for (let index = 0; index < trades; index += 1) {
      equity *= 1 + (fractions[order[index] ?? 0] ?? 0)
      if (equity < 0) {
        equity = 0
      }
      if (equity > peak) {
        peak = equity
      } else if (peak > 0) {
        const drawdown = (peak - equity) / peak
        if (drawdown > maxDrawdown) {
          maxDrawdown = drawdown
        }
      }
      if (equity <= ruinFloor) {
        ruined = true
      }
      if (sample < sampleCount && index + 1 === steps[sample]) {
        bandValues[path * sampleCount + sample] = equity
        sample += 1
      }
    }
    finals[path] = equity
    maxDrawdowns[path] = maxDrawdown * 100
    if (ruined) {
      ruinCount += 1
    }
  }

  // The recorded order replayed once, sampled at the same steps,
  // so the fan always carries the line of what actually happened.
  const recordedPath: number[] = []
  let recordedEquity = input.startEquity
  let recordedSample = 0
  for (let index = 0; index <= trades; index += 1) {
    if (recordedSample < sampleCount && index === steps[recordedSample]) {
      recordedPath.push(recordedEquity)
      recordedSample += 1
    }
    if (index < trades) {
      recordedEquity *= 1 + (fractions[index] ?? 0)
      if (recordedEquity < 0) {
        recordedEquity = 0
      }
    }
  }

  const column = new Float64Array(input.paths)
  const bands: MonteCarloBandPoint[] = []
  for (let sample = 0; sample < sampleCount; sample += 1) {
    for (let path = 0; path < input.paths; path += 1) {
      column[path] = bandValues[path * sampleCount + sample] ?? 0
    }
    const sorted = Array.from(Float64Array.from(column).sort())
    bands.push({
      step: steps[sample] ?? 0,
      p5: percentileOfSorted(sorted, 5),
      p25: percentileOfSorted(sorted, 25),
      median: percentileOfSorted(sorted, 50),
      p75: percentileOfSorted(sorted, 75),
      p95: percentileOfSorted(sorted, 95),
    })
  }

  const sortedFinals = Float64Array.from(finals).sort()
  const sortedDrawdowns = Float64Array.from(maxDrawdowns).sort()
  return {
    method: input.method,
    paths: input.paths,
    trades,
    seed: input.seed,
    ruinDrawdownPct: input.ruinDrawdownPct,
    finalP5: percentileOfSorted(Array.from(sortedFinals), 5),
    finalMedian: percentileOfSorted(Array.from(sortedFinals), 50),
    finalP95: percentileOfSorted(Array.from(sortedFinals), 95),
    finalRecorded: recordedEquity,
    maxDrawdownMedianPct: percentileOfSorted(Array.from(sortedDrawdowns), 50),
    maxDrawdownP90Pct: percentileOfSorted(Array.from(sortedDrawdowns), 90),
    ruinProbabilityPct: (ruinCount / input.paths) * 100,
    bands,
    recordedPath,
  }
}
