import { type PineRunRequest } from './pine-run-request.interface.js'

/** One debug action: a fresh run-to-point over the same request shape. */
export interface PineDebugRequest {
  readonly run: PineRunRequest
  /**
   * "bar": run to the point (targetBar, first breakpoint hit inside
   * that bar -- or its end when no breakpoint fires there);
   * breakpoints are armed on the target bar only, earlier bars are
   * just the runway. "breakpoint": run until the next breakpoint hit
   * after the continue cursor (`fromBar` / `skipHits`), or to the
   * last bar.
   */
  readonly mode: 'bar' | 'breakpoint'
  /** 0-based target bar for mode "bar"; ignored otherwise. */
  readonly targetBar?: number
  /** 1-based Pine lines carrying breakpoints. */
  readonly breakpoints: readonly number[]
  /**
   * Continue cursor, first half: hits on bars before `fromBar` are
   * ignored entirely. Defaults to bar 0 (count from the start).
   */
  readonly fromBar?: number
  /**
   * Continue cursor, second half: breakpoint hits to pass over on
   * bars from `fromBar` onward before halting. With `fromBar` set to
   * a halt's bar and `skipHits` to its `hitsOnBar`, the run halts at
   * the first hit after that halt.
   */
  readonly skipHits?: number
}
