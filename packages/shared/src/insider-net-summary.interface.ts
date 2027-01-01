/**
 * The insider net read over the trailing six months, counted from the
 * returned transactions only: classified buys against classified
 * sales, and the share balance between them (rows without a share
 * count enter the counts but not the balance).
 */
export interface InsiderNetSummary {
  readonly buyCount: number
  readonly sellCount: number
  readonly netShares: number
}
