import { type InsiderNetSummary } from './insider-net-summary.interface.js'
import { type InsiderTransaction } from './insider-transaction.interface.js'
import { type InstitutionalHolder } from './institutional-holder.interface.js'

export interface StockOwnershipResponse {
  readonly symbolId: string
  readonly source: 'yahoo'
  readonly fetchedAt: string
  readonly currency: string | null
  /** The most recent insider transactions, newest first; empty when the source reports none. */
  readonly insiderTransactions: readonly InsiderTransaction[]
  /** Null when no classified buy or sale falls inside the trailing six months. */
  readonly insiderNet: InsiderNetSummary | null
  /** The top institutional holders, largest first; empty when the source reports none. */
  readonly institutionalHolders: readonly InstitutionalHolder[]
  /** Newest filing date among the holder rows: the as-of of the block, never today. */
  readonly holdersReportDate: string | null
  /** Institutions' combined stake as a fraction, when the source reports it. */
  readonly institutionsPercentHeld: number | null
  /** How many institutions the source counts for the symbol, when it reports one. */
  readonly institutionsCount: number | null
}
