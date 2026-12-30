export interface PlacedMarkerParts {
  /**
   * Signed vertical shift applied to the glyph: always 0. The glyph
   * is exempt from placement and paints exactly at its bar anchor.
   */
  readonly glyphOffsetPx: number
  /**
   * Signed vertical shift applied to the tag from its base box
   * beside the glyph: a whole number of outward steps (about one
   * tag height each), as many as the tag needs to clear what was
   * placed before it.
   */
  readonly tagOffsetPx: number
  /**
   * False only when no fully in-pane slot exists along the tag's
   * outward ray: the caller keeps the glyph and drops the tag.
   * Also false when the marker carries no tag at all.
   */
  readonly tagVisible: boolean
}
