import { type PineDebugHaltView } from './pine-debug-halt-view.interface.js'
import { type PineErrorView } from './pine-error-view.interface.js'
import { type PineInputView } from './pine-input-view.interface.js'
import { type PineMetaView } from './pine-meta-view.interface.js'
import { type PinePropertyView } from './pine-property-view.interface.js'

export interface PineDebugResult {
  readonly protocolVersion: number
  readonly meta: PineMetaView | undefined
  readonly inputs: readonly PineInputView[]
  /** The strategy properties the debug run used; empty for studies. */
  readonly properties: readonly PinePropertyView[]
  readonly errors: readonly PineErrorView[]
  readonly warnings: readonly string[]
  /** The halt, or null when the run reached its end without halting. */
  readonly halt: PineDebugHaltView | null
  /** Last bar fully executed (-1 when none). */
  readonly completedBar: number
  readonly elapsedMs: number
}
