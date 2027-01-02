import { err, ok, type Result } from 'super-result'

import { type TesterProperties } from '@dachart/shared/tester-properties.js'

import { type RiskBookState } from './risk-book-state.interface.js'
import { type RiskCandidate } from './risk-candidate.interface.js'
import { type RiskRejection } from './risk-rejection.interface.js'
import { type PaperRiskRules } from './risk-rules.interface.js'

/**
 * Whether the side's own result sequence locks it: the last
 * `lockLosses` results on that side are all losses, and no taken
 * opposite-side trade has landed since the run completed — the
 * opposite trade is the release, exactly as the house standard
 * states it (pooled per side, per book). An opposite trade taken
 * BEFORE the run completed cannot release a lock that did not exist
 * yet, so the release scan starts after the run's newest result.
 */
function sideIsLocked(state: RiskBookState, side: 'long' | 'short', lockLosses: number): boolean {
  const results = state.closedResults
  let losses = 0
  let newestSideIndex = -1
  for (let index = results.length - 1; index >= 0; index -= 1) {
    const result = results[index]
    if (result === undefined || result.direction !== side) {
      continue
    }
    if (newestSideIndex < 0) {
      newestSideIndex = index
    }
    if (result.pnl >= 0) {
      break
    }
    losses += 1
    if (losses >= lockLosses) {
      break
    }
  }
  if (losses < lockLosses || newestSideIndex < 0) {
    return false
  }
  for (let index = newestSideIndex + 1; index < results.length; index += 1) {
    if (results[index]?.direction !== side) {
      return false
    }
  }
  return true
}

/**
 * The risk engine: every entry intent passes it before it may become
 * an order. It judges against the book's booked state and the book's
 * own rules, and a refusal is a value with the rule and the reason —
 * the caller logs it as an event, so a refused trade is visible in
 * the cockpit instead of vanishing.
 */
export class RiskEngine {
  evaluateEntry(
    state: RiskBookState,
    candidate: RiskCandidate,
    rules: PaperRiskRules,
  ): Result<void, RiskRejection> {
    const held = state.openPositions.find((position) => position.symbolId === candidate.symbolId)
    if (held !== undefined && rules.antiHedge && held.direction !== candidate.direction) {
      return err({
        rule: 'anti-hedge',
        reason: `${candidate.symbolId} is already ${held.direction} in this book; a ${candidate.direction} entry would hedge it.`,
      })
    }
    // Adding to the position already held on the symbol is the same
    // position, not a new one; a fresh symbol is what the cap counts.
    if (held === undefined && state.openPositions.length >= rules.maxConcurrentPositions) {
      return err({
        rule: 'concurrency-per-book',
        reason: `The book already holds ${state.openPositions.length} open position(s); its cap is ${rules.maxConcurrentPositions} per book.`,
      })
    }
    const notional = candidate.qty * candidate.price
    const cap = state.balance * rules.maxNotionalMultipleOfBalance
    if (notional > cap) {
      return err({
        rule: 'notional-cap',
        reason: `Entry notional ${notional} exceeds the book balance cap of ${cap}; no leverage.`,
      })
    }
    if (
      rules.streakLockLosses !== null &&
      sideIsLocked(state, candidate.direction, rules.streakLockLosses)
    ) {
      return err({
        rule: 'streak-lock',
        reason: `${rules.streakLockLosses} consecutive losses lock the ${candidate.direction} side of this book until a taken opposite-side trade releases it.`,
      })
    }
    if (
      rules.minTargetR !== null &&
      candidate.stopPrice !== undefined &&
      candidate.targetPrice !== undefined
    ) {
      const risk = Math.abs(candidate.price - candidate.stopPrice)
      const reward = Math.abs(candidate.targetPrice - candidate.price)
      if (risk <= 0 || reward / risk < rules.minTargetR) {
        return err({
          rule: 'target-r',
          reason: `The stated target gives R=${risk > 0 ? (reward / risk).toFixed(2) : 'undefined'}; the book requires at least ${rules.minTargetR}.`,
        })
      }
    }
    return ok(undefined)
  }
}

/**
 * The profile a paper instance runs under when its book definition
 * states no rules of its own. It mirrors what the tester model
 * already guarantees — one position per symbol unless the strategy
 * pyramids, no hedging inside a netted run, no leverage — so a
 * tester-faithful paper run can never diverge from the tester over a
 * rule the tester does not have (the paper spec's determinism test
 * certifies exactly that identity). The streak lock and the target
 * rule belong to house-geometry book definitions; they activate when
 * a book states them, not by default.
 */
export function defaultPaperRiskRules(properties: TesterProperties): PaperRiskRules {
  const pyramiding = typeof properties.pyramiding === 'number' ? properties.pyramiding : 0
  return {
    maxConcurrentPositions: Math.max(1, pyramiding + 1),
    antiHedge: true,
    maxNotionalMultipleOfBalance: 1,
    streakLockLosses: null,
    minTargetR: null,
  }
}
