import { describe, expect, it } from "vitest"

import {
  placeMarkerParts,
  placeTags,
  type MarkerParts,
  type TagBox,
} from "../src/web/pine/tag-collision.js"

function box(left: number, top: number, width = 60, height = 16): TagBox {
  return { left, top, width, height }
}

function marker(glyph: TagBox, direction: 1 | -1, tag?: TagBox): MarkerParts {
  return tag ? { glyph, tag, direction } : { glyph, direction }
}

describe("placeTags", () => {
  it("keeps non-overlapping tags exactly where they were anchored", () => {
    const placed = placeTags([box(0, 10), box(200, 10), box(0, 100)], 400)
    expect(placed).toEqual([
      { top: 10, visible: true },
      { top: 10, visible: true },
      { top: 100, visible: true },
    ])
  })

  it("steps a colliding tag down by a whole tag height", () => {
    const placed = placeTags([box(10, 50), box(12, 52)], 400)
    expect(placed[0]).toEqual({ top: 50, visible: true })
    expect(placed[1]).toEqual({ top: 52 + 18, visible: true })
  })

  it("steps up when stepping down would leave the pane", () => {
    const placed = placeTags([box(10, 384), box(10, 384)], 400)
    expect(placed[0]).toEqual({ top: 384, visible: true })
    expect(placed[1]).toEqual({ top: 384 - 18, visible: true })
  })

  it("drops a tag when every slot around it is taken", () => {
    const boxes = Array.from({ length: 8 }, () => box(10, 100))
    const placed = placeTags(boxes, 400)
    // The anchor plus three steps down and three up fit seven tags.
    expect(placed.filter((tag) => tag.visible)).toHaveLength(7)
    expect(placed[7]?.visible).toBe(false)
  })

  it("is deterministic: the same input places identically twice", () => {
    const boxes = [box(0, 20), box(5, 22), box(30, 21), box(200, 20)]
    expect(placeTags(boxes, 300)).toEqual(placeTags(boxes, 300))
  })

  it("lets tags at different x ranges share a row", () => {
    const placed = placeTags([box(0, 40, 50), box(120, 40, 50)], 300)
    expect(placed.every((tag) => tag.visible && tag.top === 40)).toBe(true)
  })

  it("treats obstacle boxes as already placed", () => {
    const placed = placeTags([box(10, 50)], 400, [box(10, 50)])
    expect(placed[0]).toEqual({ top: 50 + 18, visible: true })
  })
})

describe("placeMarkerParts", () => {
  it("keeps a lone marker exactly at its anchor", () => {
    const placed = placeMarkerParts([marker(box(100, 200, 9, 9), 1, box(85, 211, 40, 16))], 400)
    expect(placed).toEqual([{ glyphOffsetPx: 0, tagOffsetPx: 0, tagVisible: true }])
  })

  it("reports no tag for a marker that carries none", () => {
    const placed = placeMarkerParts([marker(box(100, 200, 9, 9), 1)], 400)
    expect(placed).toEqual([{ glyphOffsetPx: 0, tagOffsetPx: 0, tagVisible: false }])
  })

  it("steps a colliding glyph by a glyph height, not a whole marker height", () => {
    const placed = placeMarkerParts(
      [marker(box(100, 200, 9, 9), 1), marker(box(100, 200, 9, 9), 1)],
      400,
    )
    expect(placed[0]).toEqual({ glyphOffsetPx: 0, tagOffsetPx: 0, tagVisible: false })
    expect(placed[1]).toEqual({ glyphOffsetPx: 12, tagOffsetPx: 12, tagVisible: false })
  })

  it("steps a colliding above-side glyph upward, never down into its bar", () => {
    const placed = placeMarkerParts(
      [marker(box(100, 200, 9, 9), -1), marker(box(100, 200, 9, 9), -1)],
      400,
    )
    expect(placed[1]?.glyphOffsetPx).toBe(-12)
  })

  it("moves only the tag when tags collide but glyphs are far apart", () => {
    const placed = placeMarkerParts(
      [
        marker(box(100, 200, 9, 9), 1, box(80, 211, 50, 16)),
        marker(box(170, 200, 9, 9), 1, box(120, 211, 113, 16)),
      ],
      400,
    )
    expect(placed[0]).toEqual({ glyphOffsetPx: 0, tagOffsetPx: 0, tagVisible: true })
    // One tag step (16 + gaps), and the glyph stays on its line: the
    // union placer moved the whole marker, glyph included, by 29+.
    expect(placed[1]).toEqual({ glyphOffsetPx: 0, tagOffsetPx: 19, tagVisible: true })
  })

  it("lets the tag ride its glyph when the glyph had to step", () => {
    const placed = placeMarkerParts(
      [marker(box(100, 200, 9, 9), 1), marker(box(100, 200, 9, 9), 1, box(85, 211, 40, 16))],
      400,
    )
    expect(placed[1]).toEqual({ glyphOffsetPx: 12, tagOffsetPx: 12, tagVisible: true })
  })

  it("keeps a same-bar entry and exit legible without scattering them", () => {
    // The reversing pair: entry arrow and exit circle on one bar,
    // same side, both tagged. The exit glyph steps past the entry's
    // glyph and tag (30px total); the union placer needed 54px for
    // the same pair and dragged the entry's row down with it.
    const placed = placeMarkerParts(
      [
        marker(box(100, 200, 9, 9), 1, box(85, 211, 40, 16)),
        marker(box(100, 200, 9, 7), 1, box(60, 209, 90, 16)),
      ],
      400,
    )
    expect(placed[0]).toEqual({ glyphOffsetPx: 0, tagOffsetPx: 0, tagVisible: true })
    expect(placed[1]).toEqual({ glyphOffsetPx: 30, tagOffsetPx: 30, tagVisible: true })
  })

  it("leaves markers on opposite sides of their anchors alone", () => {
    const placed = placeMarkerParts(
      [
        marker(box(100, 100, 9, 9), 1, box(85, 111, 40, 16)),
        marker(box(100, 300, 9, 9), -1, box(85, 273, 40, 16)),
      ],
      400,
    )
    expect(placed).toEqual([
      { glyphOffsetPx: 0, tagOffsetPx: 0, tagVisible: true },
      { glyphOffsetPx: 0, tagOffsetPx: 0, tagVisible: true },
    ])
  })

  it("lets markers at different x ranges share a row", () => {
    const placed = placeMarkerParts(
      [
        marker(box(0, 200, 9, 9), 1, box(0, 211, 40, 16)),
        marker(box(300, 200, 9, 9), 1, box(285, 211, 40, 16)),
      ],
      400,
    )
    expect(placed.every((entry) => entry.glyphOffsetPx === 0 && entry.tagVisible)).toBe(true)
  })

  it("drops the tag when its only slots are outside the pane, keeping the glyph", () => {
    const placed = placeMarkerParts(
      [
        marker(box(100, 270, 9, 9), 1, box(85, 281, 40, 16)),
        marker(box(100, 270, 9, 9), 1, box(85, 281, 40, 16)),
      ],
      300,
    )
    expect(placed[0]).toEqual({ glyphOffsetPx: 0, tagOffsetPx: 0, tagVisible: true })
    expect(placed[1]).toEqual({ glyphOffsetPx: 0, tagOffsetPx: 0, tagVisible: false })
  })

  it("steps around an obstacle box", () => {
    const placed = placeMarkerParts([marker(box(100, 200, 9, 9), 1, box(85, 211, 40, 16))], 400, [
      box(100, 200, 40, 27),
    ])
    expect(placed).toEqual([{ glyphOffsetPx: 36, tagOffsetPx: 36, tagVisible: true }])
  })

  it("is deterministic: the same input places identically twice", () => {
    const parts = [
      marker(box(0, 20, 9, 9), 1, box(0, 31, 40, 16)),
      marker(box(5, 22, 9, 9), 1, box(0, 33, 60, 16)),
      marker(box(30, 21, 9, 9), -1, box(15, 0, 40, 16)),
      marker(box(200, 20, 9, 9), 1),
    ]
    expect(placeMarkerParts(parts, 300)).toEqual(placeMarkerParts(parts, 300))
  })

  it("keeps a whipsaw cluster's exit tags near the line (regression)", () => {
    // The EMA-cross ranging case, boxes built the way the renderer
    // builds them: flat anchor at y=300, 6px bar pitch, narrow entry
    // tags ("Long", 32px) and wide exit tags ("Close Long (+…)",
    // 113px), trades 12/18 bars apart. The union placer pushed the
    // exit tags' near edges to 66/93/66px from the anchor; part-wise
    // placement keeps every glyph on the line and the tags at
    // 31/50/31px -- only as far as real overlaps force them.
    const anchorY = 300
    const glyphTop = anchorY + 3
    const build = (bar: number, glyphHeight: number, tagWidth: number): MarkerParts => {
      const cx = 200 + bar * 6
      return marker(
        box(cx - 4.5, glyphTop, 9, glyphHeight),
        1,
        box(cx - tagWidth / 2, glyphTop + glyphHeight + 2, tagWidth, 16),
      )
    }
    const placed = placeMarkerParts(
      [
        build(0, 9, 32),
        build(12, 7, 113),
        build(18, 9, 32),
        build(30, 7, 113),
        build(36, 9, 32),
        build(48, 7, 113),
      ],
      600,
    )
    expect(placed.map((entry) => entry.glyphOffsetPx)).toEqual([0, 0, 0, 0, 0, 0])
    expect(placed.map((entry) => entry.tagOffsetPx)).toEqual([0, 19, 0, 38, 0, 19])
    expect(placed.every((entry) => entry.tagVisible)).toBe(true)
  })
})
