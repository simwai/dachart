import { type InputOverrideValue } from "./results.js"

/**
 * One input a script declares, as the engine reports it at compile
 * time. `currentValue` is the value in force for the study: the stored
 * override where one exists, the script default otherwise.
 */
export interface DeclaredInputView {
  readonly id: string
  readonly title: string
  readonly type: string
  readonly defaultValue: InputOverrideValue
  readonly currentValue: InputOverrideValue
  readonly minval?: number
  readonly maxval?: number
  readonly step?: number
  readonly options?: readonly InputOverrideValue[]
  readonly tooltip?: string
  readonly group?: string
}
