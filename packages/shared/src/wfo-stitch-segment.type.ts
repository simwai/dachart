import { type PineEquityPoint } from './pine-equity-point.interface.js'

// ---------------------------------------------------------------------------
// Stitching: fold returns chained onto the run's initial capital
export type WfoStitchSegment =
  | {
      readonly kind: 'measured'
      /** The fold run's full equity curve (the slice is taken here). */
      readonly equity: readonly PineEquityPoint[]
      readonly startMs: number
      readonly endExclusiveMs: number
      /** Bar times inside the window, for folds whose slice is empty. */
      readonly barTimes: readonly number[]
    }
  | { readonly kind: 'flat'; readonly barTimes: readonly number[] }
