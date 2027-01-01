import { type PineConsoleEntry } from './pine-console-entry.interface.js'

export interface PineConsoleModel {
  readonly entries: readonly PineConsoleEntry[]
  /** Entries the display cap dropped, 0 when it did not bite. */
  readonly truncated: number
  readonly errorCount: number
  readonly warningCount: number
}
