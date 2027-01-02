/** Samples for one `request.currency_rate(from, to)` pair: day-start ms + rate. */
export interface PineHostCurrencyRate {
  readonly from: string
  readonly to: string
  readonly samples: ReadonlyArray<{ readonly time: number; readonly value: number }>
}
