/** `props` is the engine's own field set, passed through as-is. */
export interface PineDrawingView {
  readonly id: string
  readonly kind: "line" | "label" | "box" | "table" | "polyline" | "linefill"
  /** The bar the drawing was created on (0-based). */
  readonly bar: number
  readonly props: Readonly<Record<string, unknown>>
}
