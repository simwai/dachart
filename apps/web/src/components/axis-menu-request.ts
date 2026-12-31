/** A long-press / right-click on an axis, in client coordinates. */
export interface AxisMenuRequest {
  readonly kind: "price" | "time"
  readonly x: number
  readonly y: number
}
