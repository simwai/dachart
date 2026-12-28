// Study and order tags anchor to bars, so dense scripts stack several
// tags on the same bars and they paint over each other and the candles.
// Placement is a pure pass over the tag boxes in draw order: each tag
// keeps its box unless it overlaps an already placed one, in which case
// it steps up or down by whole tag heights; a tag with no free slot is
// dropped rather than painted illegibly on top of another.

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

function boxesOverlap(a: TagBox, b: TagBox): boolean {
  return (
    a.left < b.left + b.width + BOX_GAP_PX &&
    b.left < a.left + a.width + BOX_GAP_PX &&
    a.top < b.top + b.height + BOX_GAP_PX &&
    b.top < a.top + a.height + BOX_GAP_PX
  )
}

export function placeTags(boxes: readonly TagBox[], mediaHeight: number): PlacedTag[] {
  const placed: TagBox[] = []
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
