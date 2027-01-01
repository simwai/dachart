// The Indicators modal's catalogue: the groups and rows must stay
// honest about the data behind them — a category exists only while
// it has scripts, pack authorship comes from the shipped names (never
// invented), and kinds come from each script's own declaration.

import { describe, expect, it } from 'vitest'

import { type ScriptView } from '../packages/shared/src/script-view.interface.js'
import { FREE_PACK_SCRIPTS, SAMPLE_SCRIPTS } from '../apps/web/src/pine/sample-scripts.js'
import {
  buildScriptCatalogue,
  catalogueGroups,
  filterScriptCatalogue,
  splitAuthorBracket,
} from '../apps/web/src/pine/script-catalogue.js'

function savedScript(partial: Partial<ScriptView>): ScriptView {
  return {
    id: 'saved-1',
    name: 'My Script',
    source: '//@version=5\nindicator("My Script")\nplot(close)',
    createdAt: '2026-12-30T00:00:00.000Z',
    updatedAt: '2026-12-30T00:00:00.000Z',
    ...partial,
  }
}

describe('splitAuthorBracket', () => {
  it('splits the trailing author bracket off a pack name', () => {
    expect(splitAuthorBracket('Squeeze Momentum Indicator [LazyBear]')).toEqual({
      title: 'Squeeze Momentum Indicator',
      author: 'LazyBear',
    })
  })

  it('keeps a leading bracket in the title', () => {
    expect(splitAuthorBracket('[Order] Pivot Point SuperTrend strategy [LonesomeTheBlue]')).toEqual(
      {
        title: '[Order] Pivot Point SuperTrend strategy',
        author: 'LonesomeTheBlue',
      },
    )
  })

  it('returns a bracket-less name whole, with no author', () => {
    expect(splitAuthorBracket('MACD Zero-Cross State')).toEqual({
      title: 'MACD Zero-Cross State',
    })
  })
})

describe('buildScriptCatalogue', () => {
  it('carries the built-ins and the whole free pack without saved scripts', () => {
    const entries = buildScriptCatalogue([])
    expect(entries.filter((entry) => entry.category === 'builtin')).toHaveLength(
      SAMPLE_SCRIPTS.length,
    )
    expect(entries.filter((entry) => entry.category === 'free-pack')).toHaveLength(
      FREE_PACK_SCRIPTS.length,
    )
    expect(entries.filter((entry) => entry.category === 'mine')).toHaveLength(0)
  })

  it('leaves the empty personal group out of the navigation', () => {
    const groups = catalogueGroups(buildScriptCatalogue([]))
    expect(groups.map((group) => group.category)).toEqual(['builtin', 'free-pack'])
  })

  it('puts saved scripts first, linked through their library id', () => {
    const entries = buildScriptCatalogue([savedScript({})])
    const [first] = entries
    expect(first?.category).toBe('mine')
    expect(first?.scriptId).toBe('saved-1')
    expect(first?.kind).toBe('indicator')
    expect(catalogueGroups(entries).map((group) => group.category)).toEqual([
      'mine',
      'builtin',
      'free-pack',
    ])
  })

  it("names the pack ports' authors from their shipped titles", () => {
    const entries = buildScriptCatalogue([])
    const squeeze = entries.find((entry) => entry.key === 'free-pack:pack-squeeze-momentum')
    expect(squeeze?.title).toBe('Squeeze Momentum Indicator')
    expect(squeeze?.author).toBe('LazyBear')
    expect(squeeze?.name).toBe('Squeeze Momentum Indicator [LazyBear]')
  })

  it('carries DaChart as the author of its own readings and examples', () => {
    const entries = buildScriptCatalogue([])
    const reading = entries.find((entry) => entry.key === 'free-pack:pack-macd-zero-cross-state')
    expect(reading?.author).toBe('DaChart')
    const sample = entries.find((entry) => entry.key === 'builtin:ema-rsi')
    expect(sample?.author).toBe('DaChart')
  })

  it('resolves kinds from the declarations, strategies included', () => {
    const entries = buildScriptCatalogue([])
    const strategy = entries.find(
      (entry) => entry.key === 'free-pack:pack-pivot-point-supertrend-strategy',
    )
    expect(strategy?.kind).toBe('strategy')
    const indicator = entries.find((entry) => entry.key === 'free-pack:pack-supertrend')
    expect(indicator?.kind).toBe('indicator')
  })
})

describe('filterScriptCatalogue', () => {
  const entries = buildScriptCatalogue([])

  it('matches titles case-insensitively', () => {
    const hits = filterScriptCatalogue(entries, 'supertrend')
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.every((entry) => entry.title.toLowerCase().includes('supertrend'))).toBe(true)
  })

  it('matches authors, so the pack can be browsed by author', () => {
    const hits = filterScriptCatalogue(entries, 'lonesometheblue')
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.every((entry) => entry.author === 'LonesomeTheBlue')).toBe(true)
  })

  it('treats an empty query as no filter', () => {
    expect(filterScriptCatalogue(entries, '  ')).toHaveLength(entries.length)
  })

  it('returns nothing for a query no script matches', () => {
    expect(filterScriptCatalogue(entries, 'qqe-mega-ultra')).toEqual([])
  })
})
