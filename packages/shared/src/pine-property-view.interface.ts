import { type PineInputValue } from './pine-input-value.type.js'

/**
 * One overridable `strategy()` declaration argument, projected from
 * the engine's property view: `current` is the value the run
 * actually used (host override folded in), `declared` the script's
 * own, which is what a reset returns to.
 */
export interface PinePropertyView {
  readonly key: string
  readonly title: string
  /** Engine type: "float" | "integer" | "string". */
  readonly type: string
  readonly current: PineInputValue
  readonly declared: PineInputValue
  readonly options?: string[]
  readonly unit?: string
  readonly minval?: number
  readonly group?: string
}
