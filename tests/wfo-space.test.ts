import { describe, expect, it } from 'vitest'

import { type PineInputView } from '../packages/shared/src/pine-input-view.interface.js'
import {
  auditSpace,
  candidateExcluded,
  classifyInput,
  classifyInputView,
  enumerateCandidates,
  exclusionMatches,
  fibonacciValues,
  isLengthInput,
  isPresentationInput,
  linearValues,
  rankCandidates,
  selectWinner,
  type WfoDimension,
} from '../packages/shared/src/wfo.js'
import { type WfoCandidate } from '../packages/shared/src/wfo-candidate.interface.js'
import { type WfoScoredCandidate } from '../packages/shared/src/wfo-scored-candidate.interface.js'

function view(partial: Partial<PineInputView> & { title: string }): PineInputView {
  return {
    id: 'in_0',
    type: 'float',
    defaultValue: 0,
    currentValue: 0,
    ...partial,
  }
}

describe('classifyInput', () => {
  it("classifies the engine's input types", () => {
    expect(classifyInput('integer', false)).toBe('int')
    expect(classifyInput('float', false)).toBe('float')
    expect(classifyInput('bool', false)).toBe('bool')
    expect(classifyInput('string', true)).toBe('categorical')
    expect(classifyInput('string', false)).toBe('fixed')
    expect(classifyInput('source', false)).toBe('fixed')
    expect(classifyInput('timeframe', false)).toBe('fixed')
  })

  it('detects length-type inputs by id or title', () => {
    expect(isLengthInput('fastLen', 'Fast EMA')).toBe(true)
    expect(isLengthInput('period', 'Period')).toBe(true)
    expect(isLengthInput('lookback', 'Lookback')).toBe(true)
    expect(isLengthInput('direction', 'Direction')).toBe(false)
  })
})

describe('classifyInputView', () => {
  // The engine projects untyped input() calls loosely (live audit,
  // 2026-12-30): the LTB Pivot strategy's display toggles, colour
  // inputs and option inputs all arrive typed "float". The value
  // kind, not the declared type, decides the lane.
  it('routes a boolean-defaulted input to the boolean lane whatever its projected type', () => {
    expect(
      classifyInputView(
        view({ title: 'Show Buy/Sell Labels', defaultValue: true, currentValue: true }),
      ),
    ).toBe('bool')
  })

  it('routes an option input to the categorical lane whatever its value type', () => {
    expect(
      classifyInputView(
        view({
          title: 'Source',
          defaultValue: 'High/Low',
          currentValue: 'High/Low',
          options: ['High/Low', 'Close/Open'],
        }),
      ),
    ).toBe('categorical')
    expect(
      classifyInputView(
        view({ title: 'Step', defaultValue: 0.5, currentValue: 0.5, options: [0.5, 1, 2] }),
      ),
    ).toBe('categorical')
  })

  it('holds a colour input fixed instead of varying its hex string as a number', () => {
    expect(
      classifyInputView(
        view({ title: 'Value Area Up', defaultValue: '#2962FFb3', currentValue: '#2962FFb3' }),
      ),
    ).toBe('fixed')
  })

  it('keeps genuinely numeric inputs numeric', () => {
    expect(
      classifyInputView(
        view({ title: 'ATR Factor', type: 'float', defaultValue: 3, currentValue: 3 }),
      ),
    ).toBe('float')
    expect(
      classifyInputView(
        view({ title: 'ATR Period', type: 'integer', defaultValue: 10, currentValue: 10 }),
      ),
    ).toBe('int')
    expect(
      classifyInputView(view({ title: 'Src', type: 'source', defaultValue: 1, currentValue: 1 })),
    ).toBe('fixed')
    expect(
      classifyInputView(
        view({ title: 'Mode', type: 'string', defaultValue: 'x', currentValue: 'x' }),
      ),
    ).toBe('fixed')
  })
})

describe('isPresentationInput', () => {
  it('screens display toggles, colours and display groups', () => {
    expect(isPresentationInput(view({ title: 'Show Pivot Points', defaultValue: 4 }))).toBe(true)
    expect(isPresentationInput(view({ title: 'Resistance Color', defaultValue: 4 }))).toBe(true)
    expect(isPresentationInput(view({ title: 'Text Size', defaultValue: 4 }))).toBe(true)
    expect(
      isPresentationInput(
        view({ title: 'ATR Period', defaultValue: 4, group: 'Display Settings' }),
      ),
    ).toBe(true)
    expect(
      isPresentationInput(view({ title: 'ATR Period', defaultValue: 4, group: 'Colors' })),
    ).toBe(true)
  })

  it('leaves trading parameters alone, including width and show-prefixed words', () => {
    expect(isPresentationInput(view({ title: 'Maximum Channel Width %', defaultValue: 5 }))).toBe(
      false,
    )
    expect(isPresentationInput(view({ title: 'ATR Period', defaultValue: 10 }))).toBe(false)
    expect(isPresentationInput(view({ title: 'Showa smoothing', defaultValue: 9 }))).toBe(false)
    expect(
      isPresentationInput(view({ title: 'Loopback Period', defaultValue: 290, group: 'Settings' })),
    ).toBe(false)
  })
})

describe('value generation', () => {
  it('fibonacci lengths always contain 34 and probe 55/99/144, plus the default', () => {
    const values = fibonacciValues(5, 150, 21)
    expect(values).toContain(34)
    expect(values).toContain(55)
    expect(values).toContain(99)
    expect(values).toContain(144)
    expect(values).toContain(21)
    expect([...values].sort((a, b) => a - b)).toEqual(values)
  })

  it('linear stepping inserts an off-grid default and says so', () => {
    const onGrid = linearValues(2, 30, 7, 9, true)
    expect(onGrid.values).toEqual([2, 9, 16, 23, 30])
    expect(onGrid.defaultInserted).toBe(false)
    const offGrid = linearValues(2, 30, 7, 10, true)
    expect(offGrid.values).toEqual([2, 9, 10, 16, 23, 30])
    expect(offGrid.defaultInserted).toBe(true)
  })
})

describe('exclusion rules', () => {
  const rule = { inputId: 'fastLen', op: 'gte' as const, otherInputId: 'slowLen' }

  it('matches numeric ordering comparisons', () => {
    expect(exclusionMatches(rule, { fastLen: 21, slowLen: 21 })).toBe(true)
    expect(exclusionMatches(rule, { fastLen: 9, slowLen: 21 })).toBe(false)
    expect(exclusionMatches(rule, { fastLen: 34, slowLen: 21 })).toBe(true)
  })

  it('never matches when an input is not varied or not numeric', () => {
    expect(exclusionMatches(rule, { fastLen: 21 })).toBe(false)
    expect(
      exclusionMatches({ inputId: 'a', op: 'gt', otherInputId: 'b' }, { a: 'x', b: 'y' }),
    ).toBe(false)
    expect(
      exclusionMatches(
        { inputId: 'a', op: 'eq', otherInputId: 'b' },
        { a: 'Long only', b: 'Long only' },
      ),
    ).toBe(true)
  })

  it("candidateExcluded is the disjunction over the config's rules", () => {
    expect(candidateExcluded([rule], { fastLen: 21, slowLen: 34 })).toBe(false)
    expect(candidateExcluded([rule], { fastLen: 34, slowLen: 21 })).toBe(true)
    expect(candidateExcluded([], { fastLen: 34, slowLen: 21 })).toBe(false)
  })
})

describe('enumerateCandidates', () => {
  const dimensions: readonly WfoDimension[] = [
    { inputId: 'fastLen', kind: 'int', values: [9, 21] },
    { inputId: 'slowLen', kind: 'int', values: [21, 34] },
  ]
  const base = { fastLen: 9, slowLen: 21, direction: 'Long only' }

  it("applies the fast<slow exclusion, leaving the fixture's three candidates", () => {
    const candidates = enumerateCandidates(dimensions, base, (varied) =>
      candidateExcluded([{ inputId: 'fastLen', op: 'gte', otherInputId: 'slowLen' }], varied),
    )
    expect(candidates.map((c) => [c.varied.fastLen, c.varied.slowLen])).toEqual([
      [9, 21],
      [9, 34],
      [21, 34],
    ])
    // Every candidate carries the full input record (base + varied).
    expect(candidates[0]?.inputs).toEqual({ fastLen: 9, slowLen: 21, direction: 'Long only' })
    expect(candidates[0]?.tuple).toEqual([0, 0])
    expect(candidates[2]?.tuple).toEqual([1, 1])
  })

  it('without a predicate the full cartesian product runs', () => {
    expect(enumerateCandidates(dimensions, base)).toHaveLength(4)
  })
})

describe('auditSpace', () => {
  it('counts combinations and total evaluations (probe + static + OOS runs included)', () => {
    const audit = auditSpace(
      [
        { inputId: 'fastLen', kind: 'int', values: [9, 21] },
        { inputId: 'slowLen', kind: 'int', values: [21, 34] },
      ],
      3,
    )
    expect(audit.combinations).toBe(4)
    expect(audit.totalEvaluations).toBe(4 * 3 + 3 + 1)
    expect(audit.errors).toEqual([])
  })

  it('errors on an empty space, oversized dimensions and the hard limit', () => {
    expect(auditSpace([], 3).errors).toContain('no-dimensions')
    const tooMany = auditSpace(
      [{ inputId: 'x', kind: 'int', values: Array.from({ length: 65 }, (_, i) => i) }],
      1,
    )
    expect(tooMany.errors.join(' ')).toContain('too-many-values:x:65')
    const over = auditSpace(
      [
        { inputId: 'a', kind: 'int', values: Array.from({ length: 30 }, (_, i) => i + 2) },
        { inputId: 'b', kind: 'int', values: Array.from({ length: 30 }, (_, i) => i + 2) },
      ],
      40,
    )
    expect(over.errors.join(' ')).toContain('over-hard-limit')
  })

  it('warns past the soft limit without erroring', () => {
    const audit = auditSpace(
      [{ inputId: 'a', kind: 'int', values: Array.from({ length: 60 }, (_, i) => i + 2) }],
      50,
    )
    expect(audit.errors).toEqual([])
    expect(audit.warnings.join(' ')).toContain('over-soft-limit')
  })
})

describe('winner selection', () => {
  function candidate(varied: Record<string, number>, tuple: number[]): WfoCandidate {
    return { varied, inputs: { ...varied }, tuple }
  }
  function scored(
    c: WfoCandidate,
    score: number | undefined,
    closedTrades: number,
    errored = false,
  ): WfoScoredCandidate {
    return { candidate: c, score, closedTrades, errored }
  }

  it('ranks by score, then closed trades, then the smallest tuple', () => {
    const ranked = rankCandidates([
      scored(candidate({ fastLen: 21, slowLen: 34 }, [1, 1]), 2, 12),
      scored(candidate({ fastLen: 9, slowLen: 34 }, [0, 1]), 2, 30),
      scored(candidate({ fastLen: 9, slowLen: 21 }, [0, 0]), 2, 30),
      scored(candidate({ fastLen: 5, slowLen: 8 }, [0, 0]), undefined, 99),
      scored(candidate({ fastLen: 7, slowLen: 9 }, [0, 0]), 5, 99, true),
    ])
    expect(ranked.map((entry) => entry.candidate.varied)).toEqual([
      { fastLen: 9, slowLen: 21 },
      { fastLen: 9, slowLen: 34 },
      { fastLen: 21, slowLen: 34 },
      { fastLen: 5, slowLen: 8 },
      { fastLen: 7, slowLen: 9 },
    ])
  })

  it('gates a best score of zero and selects it with the gate off', () => {
    const entries = [scored(candidate({ fastLen: 9 }, [0]), 0, 3)]
    expect(selectWinner(entries, 'stern', true).outcome).toBe('gate-blocked')
    const off = selectWinner(entries, 'stern', false)
    expect(off.outcome).toBe('selected')
    expect(off.best?.candidate.varied).toEqual({ fastLen: 9 })
  })

  it('reports an all-undefined Calmar field as score-undefined', () => {
    const entries = [scored(candidate({ fastLen: 9 }, [0]), undefined, 3)]
    expect(selectWinner(entries, 'calmar', false).outcome).toBe('score-undefined')
    // STERN is always a number, so the same field selects normally.
    expect(selectWinner(entries, 'stern', false).outcome).toBe('selected')
  })

  it('reports an all-errored field as failed', () => {
    const entries = [scored(candidate({ fastLen: 9 }, [0]), 1, 3, true)]
    expect(selectWinner(entries, 'stern', false)).toEqual({ outcome: 'failed', best: undefined })
  })
})
