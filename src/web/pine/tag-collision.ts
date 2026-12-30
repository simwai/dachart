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

export interface PlacedTag {
  readonly top: number
  readonly visible: boolean
}

const MAX_SHIFT_STEPS = 3
const BOX_GAP_PX = 1
const STEP_GAP_PX = 2

/** One trade marker as its two separately placed parts. */
export interface MarkerParts {
  /** The glyph's base box, floating just off its anchor line. */
  readonly glyph: TagBox
  /**
   * The tag's base box, riding past the glyph at the glyph's base
   * position; absent when the marker carries no text.
   */
  readonly tag?: TagBox
  /** Outward stacking direction: 1 stacks downward, -1 upward. */
  readonly direction: 1 | -1
  /**
   * The marker of the trade the user last jumped to. Priority parts
   * place before all others, so the focused trade's tag claims its
   * base slot instead of losing it to an earlier trade in a dense
   * cluster: a tester jump must always land on a labelled point.
   */
  readonly priority?: boolean
}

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

/**
 * Place trade markers under Simon's locked-glyph rule: a glyph sits
 * exactly at its bar anchor -- outside its bar's range, on its
 * prescribed side -- and NEVER moves for de-collision; overlapping
 * glyphs simply paint over each other in draw order. Only the tag is
 * placed: it keeps its base slot beside the glyph, or steps outward
 * by whole tag heights until a slot is free, because a trade whose
 * tag silently vanished is worse than a tag that travelled -- the
 * 2026-12-30 one-step cap dropped a ninth of tags in dense clusters,
 * including tags of trades a tester jump had just landed on. A
 * glyph's box still counts as placed, so tags route around glyphs --
 * never the reverse.
 *
 * Priority parts place first (each class keeps its input order, and
 * the result is returned in input order), so the focused trade's
 * tag is placed before the cluster around it can claim its slot.
 */
export function placeMarkerParts(
  parts: readonly MarkerParts[],
  mediaHeight: number,
  obstacles: readonly TagBox[] = [],
): PlacedMarkerParts[] {
  const placed: TagBox[] = [...obstacles]
  const results = new Array<PlacedMarkerParts>(parts.length)
  const order = parts
    .map((part, index) => ({ part, index }))
    .sort((a, b) => Number(b.part.priority === true) - Number(a.part.priority === true))
  for (const { part, index } of order) {
    placed.push(part.glyph)
    if (!part.tag) {
      results[index] = { glyphOffsetPx: 0, tagOffsetPx: 0, tagVisible: false }
      continue
    }
    // A const local, not part.tag inline: the overlap check below
    // runs inside a callback, where the guard's narrowing of a
    // property access does not reach.
    const tag = part.tag
    const stepPx = tag.height + STEP_GAP_PX + BOX_GAP_PX
    let result: PlacedMarkerParts = { glyphOffsetPx: 0, tagOffsetPx: 0, tagVisible: false }
    for (let step = 0; step * stepPx <= mediaHeight + tag.height; step += 1) {
      const offsetPx = step * stepPx * part.direction
      const top = tag.top + offsetPx
      const bottom = top + tag.height
      // Past the far edge a step only travels further out, so the
      // ray is exhausted; a box spilling over the far edge is on
      // that same side of the ray and never comes back either. A
      // box still entering from the near edge may become fully
      // inside on a later step, so the walk continues past it.
      if (part.direction === 1 ? top >= mediaHeight : bottom <= 0) {
        break
      }
      if (top < 0 || bottom > mediaHeight) {
        if (part.direction === 1 ? bottom > mediaHeight : top < 0) {
          break
        }
        continue
      }
      if (!placed.some((other) => boxesOverlap({ ...tag, top }, other))) {
        placed.push({ ...tag, top })
        result = { glyphOffsetPx: 0, tagOffsetPx: offsetPx === 0 ? 0 : offsetPx, tagVisible: true }
        break
      }
    }
    results[index] = result
  }
  return results
}

function boxesOverlap(a: TagBox, b: TagBox): boolean {
  return (
    a.left < b.left + b.width + BOX_GAP_PX &&
    b.left < a.left + a.width + BOX_GAP_PX &&
    a.top < b.top + b.height + BOX_GAP_PX &&
    b.top < a.top + a.height + BOX_GAP_PX
  )
}

export function placeTags(
  boxes: readonly TagBox[],
  mediaHeight: number,
  obstacles: readonly TagBox[] = [],
): PlacedTag[] {
  const placed: TagBox[] = [...obstacles]
  return boxes.map((box) => {
    const candidates: number[] = [box.top]
    for (let step = 1; step <= MAX_SHIFT_STEPS; step += 1) {
      candidates.push(box.top + step * (box.height + STEP_GAP_PX))
      candidates.push(box.top - step * (box.height + STEP_GAP_PX))
    }
    for (const top of candidates) {
      if (top < 0 || top + box.height > mediaHeight) {
        continue
      }
      const candidate: TagBox = { left: box.left, top, width: box.width, height: box.height }
      if (!placed.some((other) => boxesOverlap(candidate, other))) {
        placed.push(candidate)
        return { top, visible: true }
      }
    }
    return { top: box.top, visible: false }
  })
}
