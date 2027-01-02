import { type OrderState } from './order-state.type.js'
import { type OrderTransitionRecord } from './order-transition.interface.js'

/**
 * One order of the execution engine, as the journal persists it. The
 * order exists from the moment an approved intent is taken over —
 * before anything is sent anywhere — and its transition history is
 * the audit trail the reconciliation replays after a restart.
 */
export interface PaperOrderRecord {
  readonly id?: number
  readonly instanceId: string
  /** The intent this order executes; unique per instance, and the
   * idempotency key that makes a re-delivered intent a no-op. */
  readonly intentId: string
  readonly side: 'buy' | 'sell'
  readonly qty: number
  readonly kind: 'entry' | 'exit' | 'reversal-leg'
  readonly state: OrderState
  /** Monotonic: it can grow, never shrink. */
  readonly filledQty: number
  readonly fillPrice: number | null
  readonly filledAtMs: number | null
  readonly history: readonly OrderTransitionRecord[]
  readonly createdAt: string
  readonly updatedAt: string
}
