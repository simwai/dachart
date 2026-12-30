export interface BrandMarkOptions {
  /** Index of the main chart's canvas in the composited stack. */
  readonly mainIndex: number
  readonly pixelRatio: number
  readonly textColor: string
  /** The loaded Candle-D mark image, drawn left of the wordmark. */
  readonly markImage: HTMLImageElement
}
