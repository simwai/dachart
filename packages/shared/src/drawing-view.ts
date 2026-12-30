export interface DrawingView {
  readonly timeToX: (timeSec: number) => number | null
  readonly priceToY: (price: number) => number | null
  readonly width: number
  readonly height: number
  readonly showFibLabels: boolean
}
