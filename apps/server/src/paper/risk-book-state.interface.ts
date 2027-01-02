import { type RiskClosedResult } from './risk-closed-result.interface.js'
import { type RiskOpenPosition } from './risk-open-position.interface.js'

/** Everything the risk engine is allowed to know about a book: its
 * booked positions, its booked results, its balance. State comes
 * from the ledger (the reconciliation's projection), never from the
 * strategy host — a host that grades its own intents would grade
 * them against what it hopes is true. */
export interface RiskBookState {
  readonly openPositions: readonly RiskOpenPosition[]
  readonly closedResults: readonly RiskClosedResult[]
  readonly balance: number
}
