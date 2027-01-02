/** An entry the risk engine is asked to judge. `stopPrice` and
 * `targetPrice` are present only when the emitting host states its
 * geometry (the live books do; a tester-faithful paper run's trades
 * carry their exits inside the strategy, so the target rule stays
 * inert for them rather than inventing levels). */
export interface RiskCandidate {
  readonly symbolId: string
  readonly direction: 'long' | 'short'
  readonly qty: number
  readonly price: number
  readonly stopPrice?: number
  readonly targetPrice?: number
}
