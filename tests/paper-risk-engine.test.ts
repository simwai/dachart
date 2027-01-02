import { describe, expect, it } from 'vitest'

import { defaultPaperRiskRules, RiskEngine } from '../apps/server/src/paper/risk-engine.js'
import type { RiskBookState } from '../apps/server/src/paper/risk-book-state.interface.js'
import type { RiskCandidate } from '../apps/server/src/paper/risk-candidate.interface.js'
import type { PaperRiskRules } from '../apps/server/src/paper/risk-rules.interface.js'

const engine = new RiskEngine()

const NO_RULES: PaperRiskRules = {
  maxConcurrentPositions: 999,
  antiHedge: false,
  maxNotionalMultipleOfBalance: 1e9,
  streakLockLosses: null,
  minTargetR: null,
}

function state(partial: Partial<RiskBookState>): RiskBookState {
  return { openPositions: [], closedResults: [], balance: 10_000, ...partial }
}

function candidate(partial: Partial<RiskCandidate>): RiskCandidate {
  return { symbolId: 'sym-7', direction: 'long', qty: 1, price: 100, ...partial }
}

function ruleOf(result: ReturnType<RiskEngine['evaluateEntry']>): string | undefined {
  return result.ok ? undefined : result.error.rule
}

describe('RiskEngine — concurrency per book', () => {
  it('counts distinct symbols, not adds to a held position', () => {
    const rules: PaperRiskRules = { ...NO_RULES, maxConcurrentPositions: 2 }
    const book = state({
      openPositions: [
        { symbolId: 'sym-7', direction: 'long', qty: 1, avgPrice: 100 },
        { symbolId: 'sym-9', direction: 'short', qty: 2, avgPrice: 50 },
      ],
    })
    // A third distinct symbol breaches the cap.
    expect(ruleOf(engine.evaluateEntry(book, candidate({ symbolId: 'sym-11' }), rules))).toBe(
      'concurrency-per-book',
    )
    // An add on a held symbol is not a new position.
    expect(engine.evaluateEntry(book, candidate({ symbolId: 'sym-7' }), rules).ok).toBe(true)
    // Under the cap a fresh symbol passes.
    const oneOpen = state({
      openPositions: [{ symbolId: 'sym-7', direction: 'long', qty: 1, avgPrice: 100 }],
    })
    expect(engine.evaluateEntry(oneOpen, candidate({ symbolId: 'sym-11' }), rules).ok).toBe(true)
  })
})

describe('RiskEngine — anti-hedge', () => {
  it('refuses an opposite position on a held symbol only', () => {
    const rules: PaperRiskRules = { ...NO_RULES, antiHedge: true }
    const book = state({
      openPositions: [{ symbolId: 'sym-7', direction: 'long', qty: 1, avgPrice: 100 }],
    })
    expect(ruleOf(engine.evaluateEntry(book, candidate({ direction: 'short' }), rules))).toBe(
      'anti-hedge',
    )
    expect(engine.evaluateEntry(book, candidate({ direction: 'long' }), rules).ok).toBe(true)
    expect(
      engine.evaluateEntry(book, candidate({ symbolId: 'sym-9', direction: 'short' }), rules).ok,
    ).toBe(true)
    // Off means off.
    expect(engine.evaluateEntry(book, candidate({ direction: 'short' }), NO_RULES).ok).toBe(true)
  })
})

describe('RiskEngine — notional cap', () => {
  it('compares the entry notional with the balance multiple (house rule: no leverage)', () => {
    const rules: PaperRiskRules = { ...NO_RULES, maxNotionalMultipleOfBalance: 1 }
    const book = state({ balance: 10_000 })
    // 150 x 100 = 15,000 of notional on a 10,000 book is leverage.
    expect(ruleOf(engine.evaluateEntry(book, candidate({ qty: 150 }), rules))).toBe('notional-cap')
    // 70 x 100 = 7,000 passes.
    expect(engine.evaluateEntry(book, candidate({ qty: 70 }), rules).ok).toBe(true)
  })
})

describe('RiskEngine — streak lock (pooled per side, house standard)', () => {
  const rules: PaperRiskRules = { ...NO_RULES, streakLockLosses: 3 }
  const loss = (direction: 'long' | 'short'): { direction: 'long' | 'short'; pnl: number } => ({
    direction,
    pnl: -10,
  })
  const win = (direction: 'long' | 'short'): { direction: 'long' | 'short'; pnl: number } => ({
    direction,
    pnl: 25,
  })

  it('blocks the side after N consecutive losses on it', () => {
    const book = state({ closedResults: [loss('long'), loss('long'), loss('long')] })
    expect(ruleOf(engine.evaluateEntry(book, candidate({ direction: 'long' }), rules))).toBe(
      'streak-lock',
    )
    // The other side is untouched.
    expect(engine.evaluateEntry(book, candidate({ direction: 'short' }), rules).ok).toBe(true)
  })

  it('pools across pairs: losses on other symbols count toward the side', () => {
    // closedResults carry no symbol by design — the lock is pooled
    // over the whole book, exactly the queue-296 verdict.
    const book = state({ closedResults: [loss('long'), win('short'), loss('long'), loss('long')] })
    expect(ruleOf(engine.evaluateEntry(book, candidate({ direction: 'long' }), rules))).toBe(
      'streak-lock',
    )
  })

  it('releases the side when an opposite-side trade was taken', () => {
    const book = state({
      closedResults: [loss('long'), loss('long'), loss('long'), loss('short')],
    })
    expect(engine.evaluateEntry(book, candidate({ direction: 'long' }), rules).ok).toBe(true)
  })

  it('a win on the side breaks the streak', () => {
    const book = state({
      closedResults: [loss('long'), loss('long'), win('long'), loss('long'), loss('long')],
    })
    expect(engine.evaluateEntry(book, candidate({ direction: 'long' }), rules).ok).toBe(true)
  })

  it('fewer than N losses do not lock', () => {
    const book = state({ closedResults: [loss('long'), loss('long')] })
    expect(engine.evaluateEntry(book, candidate({ direction: 'long' }), rules).ok).toBe(true)
  })
})

describe('RiskEngine — target R floor', () => {
  it('rejects a stated target below the floor and passes an unstated one', () => {
    const rules: PaperRiskRules = { ...NO_RULES, minTargetR: 1 }
    // Entry 100, stop 90 (risk 10), target 105 (reward 5): R = 0.5.
    expect(
      ruleOf(
        engine.evaluateEntry(state({}), candidate({ stopPrice: 90, targetPrice: 105 }), rules),
      ),
    ).toBe('target-r')
    // Target 120: R = 2.
    expect(
      engine.evaluateEntry(state({}), candidate({ stopPrice: 90, targetPrice: 120 }), rules).ok,
    ).toBe(true)
    // No stated levels: the rule stays inert.
    expect(engine.evaluateEntry(state({}), candidate({}), rules).ok).toBe(true)
  })
})

describe('defaultPaperRiskRules — the tester-faithful profile', () => {
  it('derives the concurrency cap from pyramiding and keeps the rest open', () => {
    expect(defaultPaperRiskRules({})).toEqual({
      maxConcurrentPositions: 1,
      antiHedge: true,
      maxNotionalMultipleOfBalance: 1,
      streakLockLosses: null,
      minTargetR: null,
    })
    expect(defaultPaperRiskRules({ pyramiding: 3 }).maxConcurrentPositions).toBe(4)
    expect(defaultPaperRiskRules({ pyramiding: 0 }).maxConcurrentPositions).toBe(1)
  })
})
