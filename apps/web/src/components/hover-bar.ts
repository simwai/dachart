/** The bar under the crosshair, in displayed-series values. */
export interface HoverBar {
  readonly timeMs: number
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
}
