export interface BookedFunding {
  readonly settledAtMs: number
  readonly rate: number
  readonly price: number
  readonly amount: number | null
}
