import { type PineInputValue } from './pine-input-value.type.js'

export interface PineInputView {
  readonly id: string
  readonly title: string
  /** Engine type: "integer" | "float" | "bool" | "string" | "source" | ... */
  readonly type: string
  readonly defaultValue: PineInputValue
  readonly currentValue: PineInputValue
  readonly minval?: number
  readonly maxval?: number
  readonly step?: number
  readonly options?: readonly PineInputValue[]
  readonly tooltip?: string
  readonly group?: string
  /** Inputs sharing an `inline` name lay out on one row (layout only). */
  readonly inline?: string
  /**
   * `confirm = true` on the declaration: the value is meant to be
   * confirmed by pointing at the chart — the time input's
   * click-to-place arms on this flag.
   */
  readonly confirm?: boolean
}
