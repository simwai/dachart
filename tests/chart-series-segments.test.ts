import { describe, expect, it } from 'vitest'

import { splitValueSegments } from '../apps/web/src/pine/chart-series.js'

interface Point {
  readonly time: number
  readonly value?: number
}

function point(time: number, value?: number): Point {
  return value === undefined ? { time } : { time, value }
}

describe('splitValueSegments', () => {
  it("splits a series at every gap, keeping each run's points in order", () => {
    const segments = splitValueSegments([
      point(1, 10),
      point(2, 11),
      point(3),
      point(4, 20),
      point(5),
      point(6),
      point(7, 30),
      point(8, 31),
      point(9, 32),
    ])
    expect(segments).toEqual([
      [point(1, 10), point(2, 11)],
      [point(4, 20)],
      [point(7, 30), point(8, 31), point(9, 32)],
    ])
  })

  it('returns one segment for a series without gaps', () => {
    const points = [point(1, 1), point(2, 2)]
    expect(splitValueSegments(points)).toEqual([points])
  })

  it('returns nothing for an all-gap series', () => {
    expect(splitValueSegments([point(1), point(2)])).toEqual([])
  })

  it('ignores leading and trailing gaps', () => {
    expect(splitValueSegments([point(1), point(2, 5), point(3)])).toEqual([[point(2, 5)]])
  })
})
