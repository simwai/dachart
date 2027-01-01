export interface OutlierStats {
  readonly avgR: number | undefined
  readonly avgRExTop5: number | undefined
  readonly avgRExBest: number | undefined
  readonly medianR: number | undefined
  readonly top5SharePct: number | undefined
  readonly outlierCarried: boolean
}
