// Study and order tags anchor to bars, so dense scripts stack several
// tags on the same bars and they paint over each other and the candles.
// Placement is a pure pass over the tag boxes: each tag keeps its box
// unless it overlaps an already placed one, in which case it steps by
// whole tag heights. Plotshape tags (placeTags) step a few slots in
// either direction and drop when boxed in. Trade tags
// (placeMarkerParts) follow the stricter rule Simon set for fills:
// the glyph never moves, and the tag steps outward along its own side
// until it finds a free slot inside the pane, so a trade point is
// never left nameless for mere density -- a tag drops only when its
// whole outward ray is full or outside the pane.

export interface TagBox {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}
