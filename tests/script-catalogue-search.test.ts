import { describe, expect, it } from 'vitest'

import { searchShippedCatalogue } from '../apps/web/src/pine/script-catalogue'

describe('searchShippedCatalogue (library search over shipped scripts)', () => {
  it('finds a free-pack script by its author name', () => {
    const results = searchShippedCatalogue('lazybear')
    expect(results.length).toBeGreaterThan(0)
    expect(results.every((entry) => entry.category === 'free-pack' || entry.category === 'builtin'))
    expect(results.some((entry) => entry.author === 'LazyBear')).toBe(true)
  })

  it('finds every shipped script of a prolific pack author', () => {
    const results = searchShippedCatalogue('LonesomeTheBlue')
    expect(results.length).toBeGreaterThanOrEqual(3)
    expect(results.every((entry) => entry.author === 'LonesomeTheBlue'))
  })

  it('finds shipped scripts by title words', () => {
    const results = searchShippedCatalogue('supertrend')
    expect(results.some((entry) => entry.title.toLowerCase().includes('supertrend'))).toBe(true)
  })

  it('covers the built-in examples as well as the pack', () => {
    const results = searchShippedCatalogue('ema')
    expect(results.some((entry) => entry.category === 'builtin')).toBe(true)
  })

  it('returns nothing for a name nobody shipped under', () => {
    expect(searchShippedCatalogue('luxalgo')).toHaveLength(0)
  })
})
