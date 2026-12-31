import { describe, expect, it } from 'vitest'

import { hasPlotCoverageGap } from '../apps/web/src/pine/plot-coverage-gap.js'

describe('hasPlotCoverageGap', () => {
  it('reports no gap when the series start is unknown', () => {
    expect(hasPlotCoverageGap([1000], undefined)).toBe(false)
  })

  it('reports no gap when no run is applied yet', () => {
    expect(hasPlotCoverageGap([], 1000)).toBe(false)
  })

  it('reports no gap when the run starts at the series start', () => {
    expect(hasPlotCoverageGap([1000], 1000)).toBe(false)
  })

  it('reports no gap when the run starts before the series start', () => {
    expect(hasPlotCoverageGap([900], 1000)).toBe(false)
  })

  it('reports a gap when a backfill moved the series start before the run start', () => {
    expect(hasPlotCoverageGap([5000], 1000)).toBe(true)
  })

  it('reports a gap when any one of several runs starts late', () => {
    expect(hasPlotCoverageGap([1000, 7000, 1000], 1000)).toBe(true)
  })

  it('ignores applied entries without a first bar', () => {
    expect(hasPlotCoverageGap([undefined, 1000], 1000)).toBe(false)
  })
})
