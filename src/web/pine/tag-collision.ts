// Study and order tags anchor to bars, so dense scripts stack several
// tags on the same bars and they paint over each other and the candles.
// Placement is a pure pass over the tag boxes in draw order: each tag
// keeps its box unless it overlaps an already placed one, in which case
// it steps up or down by whole tag heights; a tag with no free slot is
// dropped rather than painted illegibly on top of another. Trade
// markers place by a stricter rule of their own (placeMarkerParts):
// the glyph never moves, and the tag stays beside it or drops.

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
// A trade tag may step at most once -- about one tag height -- away
// from its glyph. A tag that would have to travel further reads as
// another bar's label, so it drops instead of migrating.
const MAX_TAG_STEPS = 1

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
}

export interface PlacedMarkerParts {
  /**
   * Signed vertical shift applied to the glyph: always 0. The glyph
   * is exempt from placement and paints exactly at its bar anchor.
   */
  readonly glyphOffsetPx: number
  /**
   * Signed vertical shift applied to the tag from its base box
   * beside the glyph: 0, or one outward step (about one tag height)
   * when the base slot collides.
   */
  readonly tagOffsetPx: number
  /**
   * False when the tag finds no free slot within its one-step
   * travel: the caller keeps the glyph and drops the tag, so the
   * trade stays marked without painting an illegible stack. Also
   * false when the marker carries no tag at all.
   */
  readonly tagVisible: boolean
}

/**
 * Place trade markers in draw order under Simon's locked-glyph
 * rule: a glyph sits exactly at its bar anchor -- outside its bar's
 * range, on its prescribed side -- and NEVER moves for de-collision;
 * overlapping glyphs simply paint over each other in draw order.
 * Only the tag is placed, and its travel is capped: it keeps its
 * base slot beside the glyph, or steps outward once (about one tag
 * height) when that slot collides with an already placed glyph,
 * tag or obstacle; beyond that it is dropped, never migrated across
 * the chart. A glyph's box still counts as placed, so tags route
 * around glyphs -- never the reverse.
 *
 * The placer used to step glyphs too, and let tags compound steps
 * down a dense cluster: the 2026-12-30 label diagnosis measured
 * glyphs shifted up to 30px off their anchors and tags migrated
 * over 100px, with a ninth of tags still finding no slot. A shifted
 * glyph points at the wrong bar, which is worse than an overlap,
 * and a far-migrated tag reads as another trade's label.
 */
export function placeMarkerParts(
  parts: readonly MarkerParts[],
  mediaHeight: number,
  obstacles: readonly TagBox[] = [],
): PlacedMarkerParts[] {
  const placed: TagBox[] = [...obstacles]
  return parts.map((part) => {
    placed.push(part.glyph)
    if (!part.tag) {
      return { glyphOffsetPx: 0, tagOffsetPx: 0, tagVisible: false }
    }
    // A const local, not part.tag inline: the overlap check below
    // runs inside a callback, where the guard's narrowing of a
    // property access does not reach.
    const tag = part.tag
    const stepPx = tag.height + STEP_GAP_PX + BOX_GAP_PX
    for (let step = 0; step <= MAX_TAG_STEPS; step += 1) {
      const offsetPx = step * stepPx * part.direction
      const top = tag.top + offsetPx
      if (top < 0 || top + tag.height > mediaHeight) {
        continue
      }
      if (!placed.some((other) => boxesOverlap({ ...tag, top }, other))) {
        placed.push({ ...tag, top })
        return { glyphOffsetPx: 0, tagOffsetPx: offsetPx === 0 ? 0 : offsetPx, tagVisible: true }
      }
    }
    return { glyphOffsetPx: 0, tagOffsetPx: 0, tagVisible: false }
  })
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
