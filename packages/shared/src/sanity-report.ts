export interface SanityReport {
  readonly count: number
  readonly firstTimeMs: number
  readonly lastTimeMs: number
  readonly lastClose: number
  readonly newestAgeMinutes: number
  readonly allSane: boolean
  readonly problems: readonly string[]
}
