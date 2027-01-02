import { describe, expect, it } from 'vitest'

import type { FundingRatePoint } from '../packages/shared/src/api-types.js'
import { computeFundingReport } from '../packages/shared/src/funding.js'
import { type FundingPriceBar } from '../packages/shared/src/funding-price-bar.interface.js'
import { type FundingRange } from '../packages/shared/src/funding-range.interface.js'
import { type FundingTradeInput } from '../packages/shared/src/funding-trade-input.interface.js'

const H = 3_600_000

function bars(count: number, close = 100, startAt = 0): FundingPriceBar[] {
  return Array.from({ length: count }, (_, i) => ({ time: startAt + i * H, close }))
}

function trade(overrides: Partial<FundingTradeInput> = {}): FundingTradeInput {
  return {
    direction: 'long',
    qty: 2,
    entryTimeMs: 0,
    exitTimeMs: 10 * H,
    ...overrides,
  }
}

function point(timeMs: number, rate: number): FundingRatePoint {
  return { timeMs, rate }
}

const RANGE: FundingRange = { sinceMs: 0, untilMs: 10 * H }

describe('computeFundingReport', () => {
  it('charges a long at a positive rate: -(rate x qty x price)', () => {
    const report = computeFundingReport([trade()], [point(4 * H, 0.001)], bars(11), RANGE)
    expect(report.perTrade).toEqual([-0.2])
    expect(report.total).toBeCloseTo(-0.2)
  })

  it('pays a long at a negative rate', () => {
    const report = computeFundingReport([trade()], [point(4 * H, -0.001)], bars(11), RANGE)
    expect(report.perTrade[0]).toBeCloseTo(0.2)
    expect(report.total).toBeCloseTo(0.2)
  })

  it('mirrors the sign for a short: receives at a positive rate', () => {
    const report = computeFundingReport(
      [trade({ direction: 'short' })],
      [point(4 * H, 0.001)],
      bars(11),
      RANGE,
    )
    expect(report.perTrade[0]).toBeCloseTo(0.2)
  })

  it('charges a short at a negative rate', () => {
    const report = computeFundingReport(
      [trade({ direction: 'short' })],
      [point(4 * H, -0.001)],
      bars(11),
      RANGE,
    )
    expect(report.perTrade[0]).toBeCloseTo(-0.2)
  })

  it('sums every settlement inside the hold', () => {
    const report = computeFundingReport(
      [trade({ qty: 1 })],
      [point(2 * H, 0.001), point(6 * H, 0.002)],
      bars(11),
      RANGE,
    )
    expect(report.perTrade[0]).toBeCloseTo(-0.3)
  })

  it('excludes a settlement exactly at entry and includes one exactly at exit', () => {
    const report = computeFundingReport(
      [trade({ qty: 1 })],
      [point(0, 0.005), point(10 * H, 0.001)],
      bars(11),
      RANGE,
    )
    expect(report.perTrade[0]).toBeCloseTo(-0.1)
  })

  it('prices a settlement off the close of the bar at or before it', () => {
    const series = bars(11)
    series[4] = { time: 4 * H, close: 250 }
    const report = computeFundingReport([trade()], [point(4 * H + H / 2, 0.001)], series, RANGE)
    expect(report.perTrade[0]).toBeCloseTo(-0.5)
  })

  it('reports zero for a covered trade whose window holds no settlement', () => {
    const report = computeFundingReport(
      [trade({ entryTimeMs: 5 * H, exitTimeMs: 6 * H })],
      [point(4 * H, 0.001)],
      bars(11),
      RANGE,
    )
    expect(report.perTrade).toEqual([0])
    expect(report.total).toBe(0)
  })

  it('marks a trade uncovered when its entry predates the served range', () => {
    const report = computeFundingReport(
      [trade({ entryTimeMs: -H })],
      [point(4 * H, 0.001)],
      bars(11),
      RANGE,
    )
    expect(report.perTrade).toEqual([null])
    expect(report.total).toBeNull()
  })

  it('marks a trade uncovered when its exit runs past the served range', () => {
    const report = computeFundingReport(
      [trade({ exitTimeMs: 11 * H })],
      [point(4 * H, 0.001)],
      bars(12),
      RANGE,
    )
    expect(report.perTrade).toEqual([null])
    expect(report.total).toBeNull()
  })

  it('poisons the total when any one trade is uncovered', () => {
    const report = computeFundingReport(
      [trade(), trade({ entryTimeMs: -H, exitTimeMs: 2 * H })],
      [point(4 * H, 0.001)],
      bars(11),
      RANGE,
    )
    expect(report.perTrade[0]).toBeCloseTo(-0.2)
    expect(report.perTrade[1]).toBeNull()
    expect(report.total).toBeNull()
  })

  it('reports nothing when the exchange returned no points at all', () => {
    const report = computeFundingReport([trade()], [], bars(11), RANGE)
    expect(report.perTrade).toEqual([null])
    expect(report.total).toBeNull()
  })

  it('marks a trade uncovered when a settlement predates the first bar', () => {
    const report = computeFundingReport([trade()], [point(H, 0.001)], bars(10, 100, 2 * H), RANGE)
    expect(report.perTrade).toEqual([null])
  })

  it('accepts unsorted points', () => {
    const report = computeFundingReport(
      [trade({ qty: 1 })],
      [point(6 * H, 0.002), point(2 * H, 0.001)],
      bars(11),
      RANGE,
    )
    expect(report.perTrade[0]).toBeCloseTo(-0.3)
  })
})
