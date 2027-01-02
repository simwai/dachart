import { type PineCandle } from './pine-candle.interface.js'
import { type PineDebugVariableView } from './pine-debug-variable-view.interface.js'

export interface PineDebugHaltView {
  /** 0-based bar the run halted on. */
  readonly bar: number
  /**
   * 1-based Pine line of the breakpoint hit, or null for an end-of-bar
   * halt (run-to-bar / step), where no single line is "current".
   */
  readonly line: number | null
  /** True when the halt aborted the bar mid-execution (a breakpoint hit). */
  readonly midBar: boolean
  /** Named variables in declaration order, values at the halt point. */
  readonly variables: readonly PineDebugVariableView[]
  readonly candle: PineCandle
  /**
   * Breakpoint hits counted on the halt bar up to and including this
   * halt (for an end-of-bar halt: all hits counted on that bar).
   * "Continue" is a fresh run with `fromBar` = this bar and
   * `skipHits` = this number: the next hit after the halt point.
   */
  readonly hitsOnBar: number
}
