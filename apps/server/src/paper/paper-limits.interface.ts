export interface PaperLimits {
  readonly maxRunningPerUser: number
  readonly maxInstancesPerUser: number
  readonly maxRunningGlobal: number
  readonly warmupBars: number
}
