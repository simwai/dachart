import { type OrderEvent, type OrderState } from './order-state.type.js'

/** One journaled step of an order's life: the state it entered, the
 * event that moved it there, and when — written before the action
 * the transition authorises, so a crash leaves the journal ahead of
 * the venue, never behind it. */
export interface OrderTransitionRecord {
  readonly state: OrderState
  readonly event: OrderEvent
  readonly atMs: number
}
