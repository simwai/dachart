export interface Fill {
  readonly intentId: string
  readonly filledAtMs: number
  readonly price: number
  readonly qty: number
  /** Commission charged on this fill. Paper reports 0 because the
   * engine's fill price and trade P&L already carry the commission;
   * charging it again here would count the same cost twice. */
  readonly fee: number
  readonly venueRef?: string
}
