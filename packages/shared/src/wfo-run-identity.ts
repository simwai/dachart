export interface WfoRunIdentity {
  readonly scriptSource: string
  readonly symbol: string
  readonly timeframe: string
  readonly firstBarMs: number
  readonly lastBarMs: number
  readonly barCount: number
}
