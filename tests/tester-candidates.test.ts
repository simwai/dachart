import { describe, expect, it } from 'vitest'

import {
  allTestersEyeHidden,
  resolveTesterCandidateKey,
  testerCandidateKeys,
} from '../apps/web/src/pine/tester-candidates.js'
import { type TesterCandidateEntry } from '../apps/web/src/pine/tester-candidate-entry.interface.js'

const ENTRIES: readonly TesterCandidateEntry[] = [
  { key: '0:strat-a' },
  { key: '0:strat-b', hidden: true },
  { key: '1:strat-c', hidden: false },
]

describe('testerCandidateKeys', () => {
  it('keeps every strategy the eye left visible, in chart order', () => {
    expect(testerCandidateKeys(ENTRIES)).toEqual(['0:strat-a', '1:strat-c'])
  })

  it('treats an absent eye state as visible', () => {
    expect(testerCandidateKeys([{ key: '0:only' }])).toEqual(['0:only'])
  })

  it('is empty when every strategy is eye-hidden', () => {
    expect(testerCandidateKeys([{ key: '0:a', hidden: true }])).toEqual([])
  })
})

describe('resolveTesterCandidateKey', () => {
  it('shows the stored pick while its strategy stays visible', () => {
    expect(resolveTesterCandidateKey(ENTRIES, '1:strat-c')).toBe('1:strat-c')
  })

  it('falls back to the first visible strategy when the displayed one is eye-hidden', () => {
    expect(resolveTesterCandidateKey(ENTRIES, '0:strat-b')).toBe('0:strat-a')
  })

  it('falls back to the first visible strategy when nothing was ever picked', () => {
    expect(resolveTesterCandidateKey(ENTRIES, undefined)).toBe('0:strat-a')
  })

  it('resolves to nothing when no strategy is visible, so no stale run shows', () => {
    expect(resolveTesterCandidateKey([{ key: '0:a', hidden: true }], '0:a')).toBeUndefined()
    expect(resolveTesterCandidateKey([], undefined)).toBeUndefined()
  })
})

describe('allTestersEyeHidden', () => {
  it('is true when strategies exist but every one is eye-hidden', () => {
    expect(
      allTestersEyeHidden([
        { key: '0:a', hidden: true },
        { key: '1:b', hidden: true },
      ]),
    ).toBe(true)
  })

  it('is false with any visible strategy and with no strategies at all', () => {
    expect(allTestersEyeHidden(ENTRIES)).toBe(false)
    expect(allTestersEyeHidden([])).toBe(false)
  })
})
