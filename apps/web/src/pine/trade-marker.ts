// rajah

/** One chart marker for a strategy fill, in the main chart's terms. */
export interface TradeMarker {
  readonly timeMs: number
  /**
   * The fill bar's own extreme on the glyph's side: its low for a
   * glyph below the bar, its high for one above. The glyph floats a
   * fixed screen gap outside this price, so it stays tied to its bar
   * at any bar size.
   */
  readonly anchorPrice: number
  /** Which side of the bar the glyph sits on. */
  readonly placement: "above" | "below"
  readonly shape: "arrowUp" | "arrowDown" | "circle"
  readonly color: string
  readonly text: string
}
