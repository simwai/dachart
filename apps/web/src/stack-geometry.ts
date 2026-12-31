export interface StackGeometry {
  readonly width: number
  readonly height: number
  /** Top-left position of each input canvas, in input order. */
  readonly offsets: readonly { readonly x: number; readonly y: number }[]
}
