import { describe, expect, it } from 'vitest'

import {
  isTerminalOrderState,
  transitionOrder,
} from '../apps/server/src/paper/order-state-machine.js'
import type { OrderState } from '../apps/server/src/paper/order-state.type.js'

function walk(
  events: ReadonlyArray<
    'submit' | 'accept' | 'reject' | 'fill_partial' | 'fill' | 'cancel' | 'expire'
  >,
): OrderState {
  let state: OrderState = 'created'
  for (const event of events) {
    const next = transitionOrder(state, event)
    if (!next.ok) {
      throw new Error(`transition ${event} from ${state} failed`)
    }
    state = next.value
  }
  return state
}

describe('order state machine (live-execution spec section 2)', () => {
  it('walks the full venue path: created to filled via a partial fill', () => {
    expect(walk(['submit', 'accept', 'fill_partial', 'fill'])).toBe('filled')
    expect(walk(['submit', 'accept', 'fill'])).toBe('filled')
  })

  it('cancels from every non-terminal state and expires from accepted states', () => {
    expect(walk(['cancel'])).toBe('cancelled')
    expect(walk(['submit', 'cancel'])).toBe('cancelled')
    expect(walk(['submit', 'accept', 'cancel'])).toBe('cancelled')
    expect(walk(['submit', 'accept', 'fill_partial', 'cancel'])).toBe('cancelled')
    expect(walk(['submit', 'accept', 'expire'])).toBe('expired')
    expect(walk(['submit', 'accept', 'fill_partial', 'expire'])).toBe('expired')
  })

  it('rejects only from submitted', () => {
    expect(walk(['submit', 'reject'])).toBe('rejected')
    expect(transitionOrder('created', 'reject').ok).toBe(false)
    expect(transitionOrder('accepted', 'reject').ok).toBe(false)
  })

  it('refuses illegal transitions instead of inventing a state', () => {
    expect(transitionOrder('created', 'fill').ok).toBe(false)
    expect(transitionOrder('created', 'accept').ok).toBe(false)
    expect(transitionOrder('submitted', 'fill').ok).toBe(false)
    expect(transitionOrder('accepted', 'submit').ok).toBe(false)
    expect(transitionOrder('created', 'create').ok).toBe(false)
  })

  it('treats filled, cancelled, rejected and expired as terminal', () => {
    for (const state of ['filled', 'cancelled', 'rejected', 'expired'] as const) {
      expect(isTerminalOrderState(state)).toBe(true)
      expect(transitionOrder(state, 'submit').ok).toBe(false)
      expect(transitionOrder(state, 'cancel').ok).toBe(false)
      expect(transitionOrder(state, 'fill').ok).toBe(false)
    }
    for (const state of ['created', 'submitted', 'accepted', 'partially_filled'] as const) {
      expect(isTerminalOrderState(state)).toBe(false)
    }
  })

  it('lets only the reconciliation rewrite a state, and only with a named target', () => {
    const corrected = transitionOrder('filled', 'correct', 'cancelled')
    expect(corrected.ok).toBe(true)
    if (corrected.ok) {
      expect(corrected.value).toBe('cancelled')
    }
    expect(transitionOrder('filled', 'correct').ok).toBe(false)
    const forward = transitionOrder('submitted', 'correct', 'filled')
    expect(forward.ok).toBe(true)
  })
})
