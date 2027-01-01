import { describe, expect, it } from 'vitest'

import { type TesterRangeMessages } from '../packages/shared/src/tester-range-messages.interface.js'
import {
  closeTesterRangeDraft,
  EMPTY_TESTER_RANGE_DRAFT,
  openTesterRangeDraft,
  resolveTesterRangeDraft,
  syncTesterRangeDraft,
  testerRangeDraftCommit,
  testerRangeDraftError,
  testerRangeDraftSelection,
} from '../apps/web/src/pine/tester-range-draft-helpers.js'
import { type TesterRangeDraft } from '../apps/web/src/pine/tester-range-draft.interface.js'

const MESSAGES: TesterRangeMessages = {
  pickBothDates: 'pick both',
  unreadableDates: 'unreadable',
  startAfterEnd: 'start after end',
}

const BOUNDS = {
  startMs: Date.parse('2020-01-02T00:00:00.000Z'),
  endMs: Date.parse('2026-12-29T00:00:00.000Z'),
}

describe('syncTesterRangeDraft', () => {
  it("reopens the draft with a persisted custom selection's dates", () => {
    const draft = syncTesterRangeDraft(EMPTY_TESTER_RANGE_DRAFT, {
      preset: 'custom',
      from: '2024-01-01',
      to: '2024-12-31',
    })
    expect(draft).toEqual({ open: true, from: '2024-01-01', to: '2024-12-31' })
  })

  it("keeps the draft's own dates where the selection carries none", () => {
    const before: TesterRangeDraft = { open: false, from: '2023-05-01', to: '2023-06-01' }
    const draft = syncTesterRangeDraft(before, { preset: 'custom' })
    expect(draft).toEqual({ open: true, from: '2023-05-01', to: '2023-06-01' })
  })

  it('leaves the draft untouched for a non-custom selection', () => {
    const before: TesterRangeDraft = { open: true, from: '2023-05-01', to: '2023-06-01' }
    expect(syncTesterRangeDraft(before, { preset: '1y' })).toBe(before)
  })
})

describe('openTesterRangeDraft', () => {
  it('seeds empty dates from the data bounds', () => {
    expect(openTesterRangeDraft(EMPTY_TESTER_RANGE_DRAFT, BOUNDS)).toEqual({
      open: true,
      from: '2020-01-02',
      to: '2026-12-29',
    })
  })

  it('keeps typed dates and tolerates missing bounds', () => {
    const before: TesterRangeDraft = { open: false, from: '2024-03-01', to: '' }
    expect(openTesterRangeDraft(before, BOUNDS)).toEqual({
      open: true,
      from: '2024-03-01',
      to: '2026-12-29',
    })
    expect(openTesterRangeDraft(before, undefined)).toEqual({
      open: true,
      from: '2024-03-01',
      to: '',
    })
  })
})

describe('closeTesterRangeDraft', () => {
  it('closes an open draft and is a no-op on a closed one', () => {
    const open: TesterRangeDraft = { open: true, from: '2024-01-01', to: '2024-02-01' }
    expect(closeTesterRangeDraft(open)).toEqual({ ...open, open: false })
    expect(closeTesterRangeDraft(EMPTY_TESTER_RANGE_DRAFT)).toBe(EMPTY_TESTER_RANGE_DRAFT)
  })
})

describe('draft resolution, error and commit', () => {
  const valid: TesterRangeDraft = { open: true, from: '2024-01-01', to: '2024-12-31' }
  const reversed: TesterRangeDraft = { open: true, from: '2026-06-01', to: '2026-01-01' }

  it("builds the custom selection from the draft's dates", () => {
    expect(testerRangeDraftSelection(valid)).toEqual({
      preset: 'custom',
      from: '2024-01-01',
      to: '2024-12-31',
    })
  })

  it('resolves a valid draft and commits its selection', () => {
    const resolution = resolveTesterRangeDraft(valid, BOUNDS, MESSAGES)
    expect(resolution.status).toBe('ok')
    expect(testerRangeDraftError(valid, resolution)).toBeUndefined()
    expect(testerRangeDraftCommit(valid, resolution)).toEqual(testerRangeDraftSelection(valid))
  })

  it('surfaces the message for an invalid open draft and commits nothing', () => {
    const resolution = resolveTesterRangeDraft(reversed, BOUNDS, MESSAGES)
    expect(resolution).toEqual({ status: 'invalid', message: 'start after end' })
    expect(testerRangeDraftError(reversed, resolution)).toBe('start after end')
    expect(testerRangeDraftCommit(reversed, resolution)).toBeUndefined()
  })

  it('hides the error while the draft is closed, even when invalid', () => {
    const closed: TesterRangeDraft = { ...reversed, open: false }
    const resolution = resolveTesterRangeDraft(closed, BOUNDS, MESSAGES)
    expect(testerRangeDraftError(closed, resolution)).toBeUndefined()
  })
})
