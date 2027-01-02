/** What the reconciliation expects the venue side to show: the
 * ledger's booked truth for one instance, against which the
 * adapter's own view is checked. Signed qty: long positive, short
 * negative, flat zero. */
export interface ReconcileExpectation {
  readonly signedQty: number
  readonly avgPrice: number
  readonly cash: number
}
