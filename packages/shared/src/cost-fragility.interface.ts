export interface CostFragility {
  readonly medianHoldBars: number | undefined
  readonly totalCostSharePct: number | undefined
  readonly netAvgRAt2xCosts: number | undefined
  readonly costFragile: boolean
}
