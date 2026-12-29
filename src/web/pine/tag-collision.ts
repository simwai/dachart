// Study and order tags anchor to bars, so dense scripts stack several
// tags on the same bars and they paint over each other and the candles.
// Placement is a pure pass over the tag boxes in draw order: each tag
// keeps its box unless it overlaps an already placed one, in which case
// it steps up or down by whole tag heights; a tag with no free slot is
// dropped rather than painted illegibly on top of another. Trade
// markers place part-wise through the same overlap rule: a marker's
// glyph first, then its tag riding it.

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
const MAX_MARKER_STEPS = 6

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
  /** Signed vertical shift applied to the glyph. */
  readonly glyphOffsetPx: number
  /**
   * Signed vertical shift applied to the tag: the glyph's shift plus
   * the tag's own extra steps, so the tag rides its glyph first and
   * steps further only on its own collisions.
   */
  readonly tagOffsetPx: number
  /**
   * False when the tag finds no free slot inside the pane: the
   * caller keeps the glyph and drops the tag, so the trade stays
   * marked without painting an illegible stack. Also false when the
   * marker carries no tag at all.
   */
  readonly tagVisible: boolean
}

/**
 * Place trade markers part by part in draw order -- a marker's
 * glyph first, then its tag -- each part stepping only outward,
 * away from its anchor line. The glyph is the part that belongs to
 * the line, so it moves only when it would paint over an already
 * placed box, and then by glyph-sized steps. The tag rides its
 * glyph's shift and steps further only on its own collisions, by
 * tag-sized steps. Placing marker by marker keeps a later glyph
 * from stealing the slot an earlier tag already took.
 *
 * The parts used to place as one union box, and in a dense cluster
 * that scheme walked tags far off their line: a wide exit tag
 * grazing a neighbour's box dragged the whole marker outward by a
 * whole unit height per obstacle, the steps compounded down the
 * cluster, and a step sized by the candidate's own height could land
 * inside a taller obstacle and burn a second step on the same box.
 * Part-wise steps are sized with the overlap tolerance included, so
 * one step always clears an equal-top obstacle of the same part
 * kind, and a tag collision never moves a glyph at all.
 */
export function placeMarkerParts(
  parts: readonly MarkerParts[],
  mediaHeight: number,
  obstacles: readonly TagBox[] = [],
): PlacedMarkerParts[] {
  const stepFor = (height: number): number => height + STEP_GAP_PX + BOX_GAP_PX
  const placed: TagBox[] = [...obstacles]
  // One part's outward shift: the first step (0 included) whose box
  // sits inside the pane and clear of everything placed. When no
  // step clears, the part keeps its base position rather than
  // leaving the pane; the glyph paints there regardless, the tag
  // drops instead (its caller reads that off `fits`).
  const shiftFor = (box: TagBox, direction: 1 | -1): { offsetPx: number; fits: boolean } => {
    for (let step = 0; step <= MAX_MARKER_STEPS; step += 1) {
      const offsetPx = step * stepFor(box.height) * direction
      const top = box.top + offsetPx
      if (top < 0 || top + box.height > mediaHeight) {
        continue
      }
      if (!placed.some((other) => boxesOverlap({ ...box, top }, other))) {
        return { offsetPx: offsetPx === 0 ? 0 : offsetPx, fits: true }
      }
    }
    return { offsetPx: 0, fits: false }
  }
  return parts.map((part) => {
    const glyphShift = shiftFor(part.glyph, part.direction)
    placed.push({ ...part.glyph, top: part.glyph.top + glyphShift.offsetPx })
    if (!part.tag) {
      return {
        glyphOffsetPx: glyphShift.offsetPx,
        tagOffsetPx: glyphShift.offsetPx,
        tagVisible: false,
      }
    }
    const tagShift = shiftFor(
      { ...part.tag, top: part.tag.top + glyphShift.offsetPx },
      part.direction,
    )
    // The tag's total shift from its own base box: the glyph's shift
    // it rides, plus its own extra steps.
    const tagOffsetPx = glyphShift.offsetPx + tagShift.offsetPx
    if (tagShift.fits) {
      placed.push({ ...part.tag, top: part.tag.top + tagOffsetPx })
    }
    return {
      glyphOffsetPx: glyphShift.offsetPx,
      tagOffsetPx: tagOffsetPx === 0 ? 0 : tagOffsetPx,
      tagVisible: tagShift.fits,
    }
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
