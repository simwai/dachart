export type GraphicsItem =
  | {
      readonly kind: 'line'
      readonly time1: number
      readonly price1: number
      readonly time2: number
      readonly price2: number
      readonly color: string
      readonly width: number
      readonly dashed: boolean
      readonly extendRight: boolean
    }
  | {
      readonly kind: 'label'
      readonly time: number
      readonly price: number
      readonly text: string
      readonly color: string
      readonly textColor: string
      readonly style: string
      readonly sizePx: number
    }
  | {
      readonly kind: 'box'
      readonly time1: number
      readonly price1: number
      readonly time2: number
      readonly price2: number
      readonly background: string
      readonly border: string
      readonly borderWidth: number
      readonly borderStyle: string
      readonly extendLeft: boolean
      readonly extendRight: boolean
      /** The box's text; empty draws the bare box. */
      readonly text: string
      readonly textColor: string
      /** Absent means Pine's `auto`: the primitive fits the box. */
      readonly textSizePx?: number
      readonly textHAlign: string
      readonly textVAlign: string
      readonly textWrap: boolean
    }
  | {
      // The surface between two lines (a `linefill`) or inside a
      // closed polyline: a polygon through the given anchors in
      // order. Zone fills are a script class of their own — S/R
      // Zones' zones are linefills and nothing else — so the polygon
      // is a first-class item, not a by-product of the line pass.
      readonly kind: 'zoneFill'
      readonly points: ReadonlyArray<{ readonly time: number; readonly price: number }>
      readonly color: string
      readonly extendRight: boolean
    }
  | { readonly kind: 'band'; readonly time: number; readonly color: string }
  | {
      readonly kind: 'fill'
      readonly time: number
      readonly price1: number
      readonly price2: number
      readonly color: string
    }
  | {
      // A plotshape/trade marker's text, drawn as a small tag at its
      // bar instead of riding the chart library's marker layer: the
      // library sizes marker text from the layout font and gives it
      // no box, so a strategy's Buy/Sell/Open texts scattered across
      // the pane at full size. The tag is the Pine size the script
      // asked for, in the marker's own colours.
      readonly kind: 'markerLabel'
      readonly time: number
      /** Anchor price; absent for the pane-edge placements. */
      readonly price?: number
      readonly placement: 'above' | 'below' | 'at' | 'top' | 'bottom'
      /** Distance from the anchor to the tag's near edge; 4px when absent. */
      readonly gapPx?: number
      readonly text: string
      readonly color: string
      readonly textColor: string
      readonly sizePx: number
    }
  | {
      // A strategy fill's glyph, anchored to a price of its own (its
      // bar's extreme) rather than to the whole bar: the chart
      // library's marker layer can only sit above or below a whole
      // bar, so trade glyphs ride this primitive, where the anchor
      // is exact.
      readonly kind: 'tradeGlyph'
      readonly time: number
      readonly price: number
      readonly placement: 'above' | 'below'
      readonly shape: 'arrowUp' | 'arrowDown' | 'circle'
      readonly color: string
    }
  | {
      // A strategy fill drawn as one marker: the glyph (arrow or
      // circle) anchored to its own bar's extreme -- entries floating
      // outside the bar on the trade's side (below its low for a
      // long, above its high for a short), exits on the opposite
      // side -- with its text tag riding past the glyph on the same
      // side. The glyph is exempt from placement and sits exactly at
      // its anchor; only the tag is placed, stepping outward from
      // beside the glyph until it finds a free slot, so a fill never
      // loses its name to density; the tag's box never reaches into
      // the price axis: its left edge is clamped to the plot area.
      readonly kind: 'tradeMarker'
      readonly time: number
      /** The fill bar's extreme the glyph anchors to. */
      readonly price: number
      readonly placement: 'above' | 'below'
      readonly shape: 'arrowUp' | 'arrowDown' | 'circle'
      readonly color: string
      /** The tag text; empty draws the glyph alone. */
      readonly text: string
      readonly textColor: string
      readonly sizePx: number
      /**
       * The marker belongs to the trade the user last jumped to:
       * it places before the surrounding markers and paints after
       * them, so the jump's landing point always carries its tag.
       */
      readonly priority?: boolean
    }
