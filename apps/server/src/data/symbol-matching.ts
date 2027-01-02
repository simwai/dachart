// One ranking for every catalogue search, so a hit means the same
// thing on every source: exact matches first, then prefix, then
// substring, and a typo-tolerant tier below them that produces the
// "did you mean" effect (a mistyped query still surfaces the intended
// symbol instead of an empty list). The fuzzy tier stays cheap on
// purpose: subsequence scans plus Damerau-Levenshtein against the
// short base asset only, never against the whole catalogue entry.
//
// Above the symbol tiers sit the company-name tiers: a hit whose
// label is a company name the query names (a stock found by its
// company, "Apple" -> AAPL) outranks every symbol match, because the
// merged list's cap otherwise fills with cross-exchange fuzzy copies
// of crypto pairs and the one name hit — contributed last by the
// remote name source — is sliced off before it can surface.
import { type SymbolHit } from '@dachart/shared/symbol-hit.interface.js'
import { type SymbolMatchTier } from './symbol-match-tier.type.js'

// Sources whose own matching cannot be recomputed locally (Yahoo's
// name search) keep their hits; in the merged sort they rank below
// every locally verified tier instead of being dropped.
export const UNRANKED_TIER = 4

// The company-name tiers in the merged sort: an exact name match
// (the query is the company name, legal-form suffix aside) leads the
// whole list, a leading-words match ("Micron" for Micron Technology)
// sits just below it, and both stay above the symbol tiers.
export const NAME_EXACT_TIER = -2
export const NAME_PREFIX_TIER = -1

const QUOTE_SUFFIXES: readonly string[] = ['USDT', 'USDC', 'USD']

export function searchableForm(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

function baseForm(symbolId: string): string {
  const head = symbolId.split(/[/:]/)[0] ?? symbolId
  const form = searchableForm(head)
  // Separator-free ids ("BTCUSDT") carry the quote at the end, so it
  // has to come off there; a base that is only the quote stays as is.
  for (const quote of QUOTE_SUFFIXES) {
    if (form.length > quote.length && form.endsWith(quote)) {
      return form.slice(0, -quote.length)
    }
  }
  return form
}

function isSubsequence(needle: string, haystack: string): boolean {
  let index = 0
  for (const char of haystack) {
    if (char === needle[index]) {
      index += 1
      if (index === needle.length) {
        return true
      }
    }
  }
  return needle.length === 0
}

// True Damerau-Levenshtein: an adjacent transposition costs one edit,
// so "BCT" is one edit from "BTC" where plain Levenshtein charges two.
export function damerauLevenshtein(a: string, b: string): number {
  const maxDistance = a.length + b.length
  // The matrix carries a border row/column of maxDistance so a
  // transposition reaching back over already-seen characters prices
  // correctly; lastRowByChar tracks where each character last appeared.
  const matrix: number[][] = Array.from({ length: a.length + 2 }, () =>
    Array.from({ length: b.length + 2 }, () => 0),
  )
  const cell = (row: number, col: number): number => {
    const value = matrix[row]?.[col]
    if (value === undefined) {
      throw new Error(`damerauLevenshtein: cell ${row}/${col} read before it was set`)
    }
    return value
  }
  const setCell = (row: number, col: number, value: number): void => {
    const targetRow = matrix[row]
    if (targetRow === undefined) {
      throw new Error(`damerauLevenshtein: row ${row} written outside the matrix`)
    }
    targetRow[col] = value
  }
  setCell(0, 0, maxDistance)
  for (let i = 0; i <= a.length; i += 1) {
    setCell(i + 1, 0, maxDistance)
    setCell(i + 1, 1, i)
  }
  for (let j = 0; j <= b.length; j += 1) {
    setCell(0, j + 1, maxDistance)
    setCell(1, j + 1, j)
  }
  const lastRowByChar = new Map<string, number>()
  for (let i = 1; i <= a.length; i += 1) {
    let lastMatchCol = 0
    for (let j = 1; j <= b.length; j += 1) {
      const lastRow = lastRowByChar.get(b.charAt(j - 1)) ?? 0
      const lastCol = lastMatchCol
      let cost = 1
      if (a[i - 1] === b[j - 1]) {
        cost = 0
        lastMatchCol = j
      }
      setCell(
        i + 1,
        j + 1,
        Math.min(
          cell(i, j) + cost, // substitution or match
          cell(i + 1, j) + 1, // insertion
          cell(i, j + 1) + 1, // deletion
          cell(lastRow, lastCol) + (i - lastRow - 1) + 1 + (j - lastCol - 1), // transposition
        ),
      )
    }
    lastRowByChar.set(a.charAt(i - 1), i)
  }
  return cell(a.length + 1, b.length + 1)
}

function isFuzzyMatch(needle: string, base: string): boolean {
  if (base.length === 0) {
    return false
  }
  // The base typed out with extra letters ("etherium" for ETH) still
  // contains the base as a subsequence, and a doubled letter ("btcc"
  // for BTC) keeps the base one in the query too. The base needs at
  // least three letters for this: a one- or two-letter base is a
  // subsequence of almost any long query and would flood the tier
  // with noise (the single-letter bases B, C and T all "match"
  // "etherium" otherwise).
  if (
    needle.length >= 3 &&
    base.length >= 3 &&
    (isSubsequence(base, needle) || isSubsequence(needle, base))
  ) {
    return true
  }
  const maxDistance = needle.length >= 5 ? 2 : 1
  if (Math.abs(needle.length - base.length) > maxDistance) {
    return false
  }
  return damerauLevenshtein(needle, base) <= maxDistance
}

export function symbolMatchTier(query: string, symbolId: string): SymbolMatchTier | undefined {
  const needle = searchableForm(query)
  if (needle.length === 0) {
    return undefined
  }
  const full = searchableForm(symbolId)
  const base = baseForm(symbolId)
  if (full === needle || base === needle) {
    return 0
  }
  if (full.startsWith(needle) || base.startsWith(needle)) {
    return 1
  }
  if (full.includes(needle)) {
    return 2
  }
  if (isFuzzyMatch(needle, base)) {
    return 3
  }
  return undefined
}

// Legal-form suffixes carry no identity, so they come off the end of
// a company name (and of the query) before comparing: "Apple Inc."
// and "Apple" are the same name. Content words never strip — a
// "Bitcoin Trust" is not the name "Bitcoin".
const LEGAL_FORM_SUFFIXES: ReadonlySet<string> = new Set([
  'INC',
  'CORP',
  'CORPORATION',
  'CO',
  'COMPANY',
  'LTD',
  'LLC',
  'LLP',
  'PLC',
  'AG',
  'SA',
  'NV',
  'BV',
  'SE',
  'PTY',
])

function nameTokens(value: string): string[] {
  const tokens = value
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((token) => token.length > 0)
  while (tokens.length > 1) {
    const last = tokens[tokens.length - 1]
    if (last === undefined || !LEGAL_FORM_SUFFIXES.has(last)) {
      break
    }
    tokens.pop()
  }
  return tokens
}

// 0 when the query is the hit's company name, 1 when it is the name's
// leading words, undefined otherwise. Only a label that is a company
// name can match: the local catalogues label every hit as a pair
// ("APE / USDT · Perpetual"), and a pair label is never a name, so
// crypto hits are structurally out of this ranking and keep their
// symbol tiers. Tokens compare whole — "Micro" names no company —
// because a within-token prefix would promote names the query only
// starts to spell.
export function nameMatchTier(query: string, label: string): 0 | 1 | undefined {
  if (label.includes('/')) {
    return undefined
  }
  const needle = nameTokens(query)
  const name = nameTokens(label)
  if (needle.length === 0 || name.length === 0) {
    return undefined
  }
  if (needle.length > name.length) {
    return undefined
  }
  for (let index = 0; index < needle.length; index += 1) {
    if (needle[index] !== name[index]) {
      return undefined
    }
  }
  return needle.length === name.length ? 0 : 1
}

// The tier a hit carries in the merged cross-source sort: a company
// name the query names outranks every symbol match (see the header),
// then the locally verified symbol tiers, then the hits no local
// tier claims.
function mergedTier(hit: SymbolHit, query: string): number {
  const nameTier = nameMatchTier(query, hit.label)
  if (nameTier === 0) {
    return NAME_EXACT_TIER
  }
  if (nameTier === 1) {
    return NAME_PREFIX_TIER
  }
  return symbolMatchTier(query, hit.symbolId) ?? UNRANKED_TIER
}

interface ScoredHit {
  readonly hit: SymbolHit
  readonly tier: number
  readonly baseLength: number
}

function compareScored(a: ScoredHit, b: ScoredHit): number {
  return (
    a.tier - b.tier || a.baseLength - b.baseLength || a.hit.symbolId.localeCompare(b.hit.symbolId)
  )
}

// For local catalogues: only matches are returned, best first.
export function rankSymbolHits(hits: readonly SymbolHit[], query: string): SymbolHit[] {
  if (searchableForm(query).length === 0) {
    return [...hits]
  }
  const scored: ScoredHit[] = []
  for (const hit of hits) {
    const tier = symbolMatchTier(query, hit.symbolId)
    if (tier !== undefined) {
      scored.push({ hit, tier, baseLength: baseForm(hit.symbolId).length })
    }
  }
  return scored.sort(compareScored).map((entry) => entry.hit)
}

// For the merged cross-source list: nothing is dropped (a remote
// source's name matches cannot be re-scored locally), but every
// locally verifiable exact/prefix/substring hit outranks the hits no
// local tier claims — except a company name the query names, which
// leads the list (see mergedTier). The sort is by tier only and
// stable, so within a tier the merge order (source priority, each
// source's own ranking) survives untouched.
export function sortSymbolHits(hits: readonly SymbolHit[], query: string): SymbolHit[] {
  return hits
    .map((hit) => ({ hit, tier: mergedTier(hit, query) }))
    .sort((a, b) => a.tier - b.tier)
    .map((entry) => entry.hit)
}
