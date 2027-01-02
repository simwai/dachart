import { err, ok, type Result } from 'super-result'

import { type OrderEvent, type OrderState } from './order-state.type.js'

/**
 * The order state machine as a typed transition table (the
 * live-execution spec's own-build recommendation: the table is the
 * documentation and is directly testable). One function takes a
 * state plus an event and returns the next state or an error for an
 * illegal transition — no caller moves an order by writing a state
 * directly.
 *
 * Who may fire what (spec section 2):
 * - `submit`: only the execution engine, only at the next bar's open,
 *   only with the transition journaled first.
 * - `accept` / `reject` / `fill_partial` / `fill` / `expire`: only the
 *   venue client, from venue events. A paper venue confirms
 *   immediately, but it reports through the same events.
 * - `cancel`: the engine's cancel wish or the reconciliation, and the
 *   terminal state counts only once the venue side confirms it — for
 *   paper the ledger is the venue, so its confirmation is the write
 *   itself.
 * - `correct`: only the reconciliation, only from the venue's order
 *   and fill history; it is the one event that may rewrite a terminal
 *   state, and it always lands in the journal.
 */
/** Terminal states have no outgoing transitions of their own; only
 * the reconciliation's `correct` event may rewrite them. */
const NO_TRANSITIONS: Readonly<Partial<Record<OrderEvent, OrderState>>> = {}

const TABLE: Readonly<Record<OrderState, Readonly<Partial<Record<OrderEvent, OrderState>>>>> = {
  created: { submit: 'submitted', cancel: 'cancelled' },
  submitted: { accept: 'accepted', reject: 'rejected', cancel: 'cancelled' },
  accepted: {
    fill_partial: 'partially_filled',
    fill: 'filled',
    cancel: 'cancelled',
    expire: 'expired',
  },
  partially_filled: {
    fill_partial: 'partially_filled',
    fill: 'filled',
    cancel: 'cancelled',
    expire: 'expired',
  },
  filled: NO_TRANSITIONS,
  cancelled: NO_TRANSITIONS,
  rejected: NO_TRANSITIONS,
  expired: NO_TRANSITIONS,
}

const TERMINAL: ReadonlySet<OrderState> = new Set(['filled', 'cancelled', 'rejected', 'expired'])

export function isTerminalOrderState(state: OrderState): boolean {
  return TERMINAL.has(state)
}

export function transitionOrder(
  state: OrderState,
  event: OrderEvent,
  correctedState?: OrderState,
): Result<OrderState, Error> {
  if (event === 'create') {
    return err(new Error('Creation is the genesis of an order, not a transition.'))
  }
  if (event === 'correct') {
    if (correctedState === undefined) {
      return err(new Error('A correction must name the state it corrects to.'))
    }
    return ok(correctedState)
  }
  const next = TABLE[state][event]
  if (next === undefined) {
    return err(new Error(`Illegal order transition: ${event} on a ${state} order.`))
  }
  return ok(next)
}
