export interface WfoProgress {
  readonly phase: "probe" | "static" | "fold" | "stitched"
  readonly foldsCompleted: number
  readonly foldsTotal: number
  readonly candidatesCompleted: number
  readonly candidatesTotal: number
  readonly elapsedMs: number
  readonly probeMs: number | undefined
  readonly estimatedTotalMs: number | undefined
}
