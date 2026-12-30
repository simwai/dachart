import { type PineInputValue } from "./pine.js"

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
}
