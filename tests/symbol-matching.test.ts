import { describe, expect, it } from 'vitest'

import { type SymbolHit } from '../packages/shared/src/symbol-hit.interface.js'
import {
  damerauLevenshtein,
  nameMatchTier,
  rankSymbolHits,
  sortSymbolHits,
  symbolMatchTier,
} from '../apps/server/src/data/symbol-matching.js'

function hit(symbolId: string): SymbolHit {
  return { symbolId, source: 'bybit', label: symbolId }
}

describe('damerauLevenshtein', () => {
  it('charges one edit for an adjacent transposition', () => {
    expect(damerauLevenshtein('BCT', 'BTC')).toBe(1)
    expect(damerauLevenshtein('TEH', 'ETH')).toBe(1)
  })

  it('matches plain edit distance when no transposition helps', () => {
    expect(damerauLevenshtein('BTC', 'BTC')).toBe(0)
    expect(damerauLevenshtein('BTCC', 'BTC')).toBe(1)
    expect(damerauLevenshtein('SOL', 'DOGE')).toBe(3)
  })
})

describe('symbolMatchTier', () => {
  it('ranks exact, prefix and substring matches in that order', () => {
    expect(symbolMatchTier('eth', 'ETHUSDT')).toBe(0)
    expect(symbolMatchTier('eth', 'ETHFIUSDT')).toBe(1)
    expect(symbolMatchTier('eth', 'ETHBTCUSDT')).toBe(1)
    expect(symbolMatchTier('usdt', 'ETHUSDT')).toBe(2)
  })

  it('understands separator-free and unified symbol ids alike', () => {
    expect(symbolMatchTier('btc', 'BTC/USDT')).toBe(0)
    expect(symbolMatchTier('btcusdt', 'BTC/USDT:USDT')).toBe(1)
    expect(symbolMatchTier('btc', 'BTC-USD')).toBe(0)
  })

  it('surfaces the intended symbol for mistyped queries', () => {
    expect(symbolMatchTier('btcc', 'BTCUSDT')).toBe(3)
    expect(symbolMatchTier('bct', 'BTCUSDT')).toBe(3)
    expect(symbolMatchTier('etherium', 'ETHUSDT')).toBe(3)
  })

  it('does not let one-letter bases subsequence-match long queries', () => {
    expect(symbolMatchTier('etherium', 'HUSDT')).toBeUndefined()
    expect(symbolMatchTier('etherium', 'TUSDT')).toBeUndefined()
    const ranked = rankSymbolHits([hit('HUSDT'), hit('MUSDT'), hit('ETHUSDT')], 'etherium')
    expect(ranked.map((entry) => entry.symbolId)).toEqual(['ETHUSDT'])
  })

  it('returns undefined for unrelated queries', () => {
    expect(symbolMatchTier('zzzz', 'BTCUSDT')).toBeUndefined()
    expect(symbolMatchTier('', 'BTCUSDT')).toBeUndefined()
  })
})

describe('rankSymbolHits', () => {
  it('puts the exact match ahead of pairs that merely contain it', () => {
    const ranked = rankSymbolHits([hit('SOLAYERUSDT'), hit('SOLUSDT'), hit('SOLFIUSDT')], 'sol')
    expect(ranked.map((entry) => entry.symbolId)).toEqual(['SOLUSDT', 'SOLFIUSDT', 'SOLAYERUSDT'])
  })

  it('drops non-matches and keeps fuzzy hits below exact ones', () => {
    const ranked = rankSymbolHits([hit('XRPUSDT'), hit('BTCUSDT')], 'btcc')
    expect(ranked.map((entry) => entry.symbolId)).toEqual(['BTCUSDT'])
  })

  it('keeps catalogue order for an empty query', () => {
    const hits = [hit('BTCUSDT'), hit('ETHUSDT')]
    expect(rankSymbolHits(hits, '')).toEqual(hits)
  })
})

describe('nameMatchTier', () => {
  it('matches a company name exactly, legal-form suffix aside', () => {
    expect(nameMatchTier('Apple', 'Apple Inc.')).toBe(0)
    expect(nameMatchTier('apple', 'Apple Inc.')).toBe(0)
    expect(nameMatchTier('Apple Inc.', 'Apple Inc.')).toBe(0)
    expect(nameMatchTier('Microsoft', 'Microsoft Corporation')).toBe(0)
    expect(nameMatchTier('Tesla', 'Tesla, Inc.')).toBe(0)
  })

  it("matches the name's leading words as a prefix", () => {
    expect(nameMatchTier('Micron', 'Micron Technology, Inc.')).toBe(1)
    expect(nameMatchTier('Apple', 'Apple Hospitality REIT, Inc.')).toBe(1)
  })

  it('never matches a name the query does not lead with', () => {
    expect(nameMatchTier('Bitcoin', 'Grayscale Bitcoin Trust')).toBeUndefined()
    expect(nameMatchTier('Technology', 'Micron Technology, Inc.')).toBeUndefined()
  })

  it('compares whole tokens, so a spelled-out prefix or a ticker names nothing', () => {
    expect(nameMatchTier('Micro', 'Micron Technology, Inc.')).toBeUndefined()
    expect(nameMatchTier('MU', 'Micron Technology, Inc.')).toBeUndefined()
    expect(nameMatchTier('AAPL', 'Apple Inc.')).toBeUndefined()
  })

  it('never treats a pair label as a company name', () => {
    expect(nameMatchTier('APE', 'APE / USDT · Perpetual')).toBeUndefined()
    expect(nameMatchTier('Apple', 'AAPL / USDT · Perpetual')).toBeUndefined()
  })

  it('matches nothing for an empty query or label', () => {
    expect(nameMatchTier('', 'Apple Inc.')).toBeUndefined()
    expect(nameMatchTier('Apple', '')).toBeUndefined()
  })
})

describe('sortSymbolHits', () => {
  it('keeps hits whose matching cannot be recomputed, ranked last', () => {
    const sorted = sortSymbolHits([hit('MSFT'), hit('ETHUSDT')], 'eth')
    expect(sorted.map((entry) => entry.symbolId)).toEqual(['ETHUSDT', 'MSFT'])
  })

  it('preserves the incoming order within one tier', () => {
    const sorted = sortSymbolHits([hit('BTCUSDT'), hit('BTC/USDT')], 'a')
    expect(sorted.map((entry) => entry.symbolId)).toEqual(['BTCUSDT', 'BTC/USDT'])
  })

  it('lifts the company the query names above every symbol match', () => {
    const flood: SymbolHit = {
      symbolId: 'APEUSDT',
      source: 'bybit',
      label: 'APE / USDT · Perpetual',
    }
    const named: SymbolHit = { symbolId: 'AAPL', source: 'yahoo', label: 'Apple Inc.' }
    const sorted = sortSymbolHits([flood, named], 'Apple')
    expect(sorted.map((entry) => entry.symbolId)).toEqual(['AAPL', 'APEUSDT'])
  })

  it('lifts a leading-words name match above the fuzzy tiers', () => {
    const fuzzy: SymbolHit = {
      symbolId: 'MONUSDT',
      source: 'bybit',
      label: 'MON / USDT · Perpetual',
    }
    const named: SymbolHit = { symbolId: 'MU', source: 'yahoo', label: 'Micron Technology, Inc.' }
    const sorted = sortSymbolHits([fuzzy, named], 'Micron')
    expect(sorted.map((entry) => entry.symbolId)).toEqual(['MU', 'MONUSDT'])
  })
})
