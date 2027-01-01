import { describe, expect, it } from 'vitest'

import { percentileOfSorted, runMonteCarlo } from '../packages/shared/src/monte-carlo.js'
import { type MonteCarloInput } from '../packages/shared/src/monte-carlo-input.interface.js'

function input(overrides: Partial<MonteCarloInput> = {}): MonteCarloInput {
  return {
    returns: [0.02, -0.01, 0.03, -0.02, 0.01, -0.005, 0.015, -0.01],
    startEquity: 10_000,
    paths: 200,
    method: 'permutation',
    seed: 445,
    ruinDrawdownPct: 25,
    ...overrides,
  }
}

describe('percentileOfSorted', () => {
  it('interpolates linearly between ranks', () => {
    const sorted = [1, 2, 3, 4]
    expect(percentileOfSorted(sorted, 0)).toBe(1)
    expect(percentileOfSorted(sorted, 25)).toBe(1.75)
    expect(percentileOfSorted(sorted, 50)).toBe(2.5)
    expect(percentileOfSorted(sorted, 100)).toBe(4)
  })

  it('reads a single value at every percentile', () => {
    expect(percentileOfSorted([7], 5)).toBe(7)
    expect(percentileOfSorted([7], 95)).toBe(7)
  })
})

describe('runMonteCarlo', () => {
  it('replays identically for the same seed', () => {
    const first = runMonteCarlo(input())
    const second = runMonteCarlo(input())
    expect(first).toEqual(second)
  })

  it('draws a different spread for a different seed under bootstrap', () => {
    const first = runMonteCarlo(input({ method: 'bootstrap', seed: 1 }))
    const second = runMonteCarlo(input({ method: 'bootstrap', seed: 2 }))
    expect(first?.finalMedian).not.toBe(second?.finalMedian)
  })

  it('keeps every permutation path at the recorded final equity', () => {
    // Compounding a fixed set of fractions is order-independent at
    // the endpoint: reordering can only change the road, never the
    // destination. The fan must therefore close at the recorded
    // final from every side.
    const result = runMonteCarlo(input())
    expect(result).toBeDefined()
    expect(result?.finalP5).toBeCloseTo(result?.finalRecorded ?? 0, 6)
    expect(result?.finalMedian).toBeCloseTo(result?.finalRecorded ?? 0, 6)
    expect(result?.finalP95).toBeCloseTo(result?.finalRecorded ?? 0, 6)
    const lastBand = result?.bands[result.bands.length - 1]
    expect(lastBand?.p5).toBeCloseTo(result?.finalRecorded ?? 0, 6)
    expect(lastBand?.p95).toBeCloseTo(result?.finalRecorded ?? 0, 6)
  })

  it('collapses the fan when every trade is identical', () => {
    const result = runMonteCarlo(
      input({ returns: [0.1, 0.1, 0.1, 0.1], method: 'bootstrap', paths: 50 }),
    )
    const expected = 10_000 * 1.1 ** 4
    expect(result?.finalP5).toBeCloseTo(expected, 6)
    expect(result?.finalP95).toBeCloseTo(expected, 6)
    expect(result?.maxDrawdownMedianPct).toBe(0)
    expect(result?.ruinProbabilityPct).toBe(0)
    for (const band of result?.bands ?? []) {
      expect(band.p5).toBeCloseTo(band.p95, 6)
    }
  })

  it('counts ruin on the paths whose order crosses the line', () => {
    // Two trades, +50% and −40% on 100: the gain first ends at 90
    // without ever touching the 75 floor; the loss first drops to
    // 60 and ruins. Half of all orderings ruin, and a seeded
    // permutation run of this size must land near that half.
    const result = runMonteCarlo(
      input({ returns: [0.5, -0.4], startEquity: 100, paths: 2_000, seed: 7 }),
    )
    expect(result?.ruinProbabilityPct).toBeGreaterThan(35)
    expect(result?.ruinProbabilityPct).toBeLessThan(65)
  })

  it('never ruins a bootstrap run over an all-winning series', () => {
    const result = runMonteCarlo(
      input({ returns: [0.05, 0.02, 0.03, 0.01], method: 'bootstrap', paths: 100 }),
    )
    expect(result?.ruinProbabilityPct).toBe(0)
    expect(result?.finalP5).toBeGreaterThan(10_000)
  })

  it('floors a blown account at zero instead of compounding it back', () => {
    const result = runMonteCarlo(
      input({ returns: [-1.5, 0.5], startEquity: 100, paths: 10, seed: 3 }),
    )
    expect(result?.finalP95).toBeLessThanOrEqual(100)
    expect(result?.finalMedian).toBe(0)
  })

  it('stays absent when there is nothing honest to simulate', () => {
    expect(runMonteCarlo(input({ returns: [] }))).toBeUndefined()
    expect(runMonteCarlo(input({ paths: 0 }))).toBeUndefined()
    expect(runMonteCarlo(input({ startEquity: 0 }))).toBeUndefined()
    expect(runMonteCarlo(input({ startEquity: -5 }))).toBeUndefined()
  })

  it('samples the fan at bounded steps on a long trade list', () => {
    const returns = Array.from({ length: 5_000 }, (_, index) => (index % 7 === 0 ? -0.01 : 0.004))
    const result = runMonteCarlo(input({ returns, paths: 100 }))
    expect(result?.trades).toBe(5_000)
    expect(result?.bands.length).toBeLessThanOrEqual(122)
    expect(result?.bands[result.bands.length - 1]?.step).toBe(5_000)
    expect(result?.recordedPath.length).toBe(result?.bands.length)
  })
})
