import { describe, expect, it } from 'vitest'

import { activeIndexAfterRemove } from '../apps/web/src/utils/market/ticker-row.js'

describe('activeIndexAfterRemove', () => {
  it('shifts the active index down when an earlier chip is removed', () => {
    expect(activeIndexAfterRemove(2, 0, 3)).toBe(1)
  })

  it('lands on the neighbour that slid in when the active chip is removed', () => {
    expect(activeIndexAfterRemove(1, 1, 3)).toBe(1)
  })

  it('lands on the new last chip when the active last chip is removed', () => {
    expect(activeIndexAfterRemove(3, 3, 3)).toBe(2)
  })

  it('keeps the active index when a later chip is removed', () => {
    expect(activeIndexAfterRemove(0, 2, 3)).toBe(0)
  })
})
