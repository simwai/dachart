import { type AdapterBalance } from './adapter-balance.interface.js'
import { type AdapterPosition } from './adapter-position.interface.js'
import { type Fill } from './fill.interface.js'

/** The ledger reads the paper adapter reconciles against after every
 * execute(): fills already booked, and the account's own truth. */
export interface PaperLedgerView {
  fillForIntent(intentId: string): Promise<Fill | undefined>
  position(): Promise<AdapterPosition>
  balance(): Promise<AdapterBalance>
}
