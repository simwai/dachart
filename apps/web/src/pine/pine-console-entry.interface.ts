import { type PineConsoleKind } from './pine-console-kind.type.js'
import { type PineConsoleLevel } from './pine-console-level.type.js'

export interface PineConsoleEntry {
  readonly kind: PineConsoleKind
  readonly level: PineConsoleLevel
  readonly message: string
  /** 1-based source line, for diagnostics that carry one. */
  readonly line?: number
  /** 0-based source column, as the engine reports it. */
  readonly col?: number
  /** 0-based bar the entry belongs to, for runtime errors and logs. */
  readonly bar?: number
  /** Bar open time (epoch ms), for log entries. */
  readonly timeMs?: number
}
