export interface OrderIntent {
  readonly instanceId: string
  /** Deterministic: instance + engine trade id + leg. A repeated
   * delivery of the same intent is a no-op returning the original fill. */
  readonly intentId: string
  readonly side: 'buy' | 'sell'
  readonly qty: number
  readonly kind: 'entry' | 'exit' | 'reversal-leg'
  /** The closed bar whose close produced the signal. */
  readonly reasonBarTimeMs: number
  /** The bar open at which the engine fills this intent. */
  readonly fillTimeMs: number
  /** The engine's fill price for this intent, costs already inside. */
  readonly engineRefPrice: number
  readonly engineTradeId: string
}
