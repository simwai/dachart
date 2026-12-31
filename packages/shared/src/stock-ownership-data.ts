import { type InsiderTransaction } from './insider-transaction.js'
import { type InstitutionalHolder } from './institutional-holder.js'

/**
 * The ownership payload as the adapter parsed it: every insider
 * transaction the source returned (the service, not the adapter,
 * decides how many the panel lists, because the six-month net read
 * counts the full returned set) plus the holder rows and the
 * breakdown figures.
 */
export interface StockOwnershipData {
  readonly currency: string | null
  readonly insiderTransactions: readonly InsiderTransaction[]
  readonly institutionalHolders: readonly InstitutionalHolder[]
  readonly institutionsPercentHeld: number | null
  readonly institutionsCount: number | null
}
