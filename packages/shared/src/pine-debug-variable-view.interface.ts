/** One inspected variable at the halt point; `null` is Pine `na`. */
export interface PineDebugVariableView {
  readonly name: string
  readonly value: number | string | boolean | null
}
