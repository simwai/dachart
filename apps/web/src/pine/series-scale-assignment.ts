export interface SeriesScaleAssignment {
  /** The Lightweight Charts price scale id the series attaches to. */
  readonly priceScaleId: string
  /** Whether the assignment follows the pane's price-scale side when
   * the user moves it (price-scale series) or names a fixed scale of
   * its own (a panel study's own scale). */
  readonly followsPaneSide: boolean
  /** Whether the series' last value shows as a chip on its scale. A
   * chip is the scale's own label; a foreign-magnitude series never
   * earns one on the price scale. */
  readonly lastValueVisible: boolean
  /** Whether the series stays out of its scale's autoscale range. */
  readonly excludeFromAutoscale: boolean
}
