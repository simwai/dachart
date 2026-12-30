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

  it("never moves a glyph, even when glyphs collide head-on", () => {
    const placed = placeMarkerParts(
      [marker(box(100, 200, 9, 9), 1), marker(box(100, 200, 9, 9), 1)],
      400,
    )
    expect(placed[0]).toEqual({ glyphOffsetPx: 0, tagOffsetPx: 0, tagVisible: false })
    expect(placed[1]).toEqual({ glyphOffsetPx: 0, tagOffsetPx: 0, tagVisible: false })
  })

  it("never moves an above-side glyph either: it paints at its anchor, overlap or not", () => {
    const placed = placeMarkerParts(
      [marker(box(100, 200, 9, 9), -1), marker(box(100, 200, 9, 9), -1)],
      400,
    )
    expect(placed[1]?.glyphOffsetPx).toBe(0)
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

  it("keeps the tag beside its glyph even when the glyphs themselves overlap", () => {
    const placed = placeMarkerParts(
      [marker(box(100, 200, 9, 9), 1), marker(box(100, 200, 9, 9), 1, box(85, 211, 40, 16))],
      400,
    )
    expect(placed[1]).toEqual({ glyphOffsetPx: 0, tagOffsetPx: 0, tagVisible: true })
  })

  it("keeps a same-bar entry and exit at their anchors, stepping only the exit tag once", () => {
    // The reversing pair: entry arrow and exit circle on one bar,
    // same side, both tagged. Both glyphs stay on the bar's extreme;
    // the exit's wide tag overlaps the entry's glyph and tag at its
    // base slot, so it steps outward once -- one tag height -- and
    // clears both.
    const placed = placeMarkerParts(
      [
        marker(box(100, 200, 9, 9), 1, box(85, 211, 40, 16)),
        marker(box(100, 200, 9, 7), 1, box(60, 209, 90, 16)),
      ],
      400,
    )
    expect(placed[0]).toEqual({ glyphOffsetPx: 0, tagOffsetPx: 0, tagVisible: true })
    expect(placed[1]).toEqual({ glyphOffsetPx: 0, tagOffsetPx: 19, tagVisible: true })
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

  it("routes the tag around an obstacle box but leaves the glyph under it", () => {
    const placed = placeMarkerParts([marker(box(100, 200, 9, 9), 1, box(85, 211, 40, 16))], 400, [
      box(100, 200, 40, 27),
    ])
    expect(placed).toEqual([{ glyphOffsetPx: 0, tagOffsetPx: 19, tagVisible: true }])
  })

  it("caps tag travel at one step in a dense cluster and drops the excess tags", () => {
    // Twelve markers on the same bar and side, boxes built the way
    // the renderer builds them. The old placer walked glyphs off
    // their anchors and tags up to six steps down the cluster; now
    // every glyph stays at its anchor, a tag moves at most one step
    // (16 + gaps = 19px), and with identical tag boxes only the base
    // slot and the one-step slot are reachable -- the other ten
    // tags drop instead of migrating.
    const parts = Array.from({ length: 12 }, () =>
      marker(box(100, 200, 9, 9), 1, box(85, 211, 40, 16)),
    )
    const placed = placeMarkerParts(parts, 400)
    expect(placed.every((entry) => entry.glyphOffsetPx === 0)).toBe(true)
    expect(placed.filter((entry) => entry.tagVisible)).toHaveLength(2)
    expect(placed.map((entry) => entry.tagOffsetPx)).toEqual([0, 19, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    expect(placed.every((entry) => Math.abs(entry.tagOffsetPx) <= 19)).toBe(true)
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

  it("keeps a whipsaw cluster's glyphs on their bars and its tags within one step (regression)", () => {
    // The EMA-cross ranging case, boxes built the way the renderer
    // builds them: flat anchor at y=300, 6px bar pitch, narrow entry
    // tags ("Long", 32px) and wide exit tags ("Close Long (+…)",
    // 113px), trades 12/18 bars apart. Every glyph stays at its bar;
    // the wide exit tags step once where they graze a neighbour. The
    // fourth tag's single step lands inside the second tag's stepped
    // box, so under the travel cap it drops rather than migrating
    // the 38px the uncapped placer used to give it.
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
    expect(placed.map((entry) => entry.tagOffsetPx)).toEqual([0, 19, 0, 0, 0, 19])
    expect(placed.map((entry) => entry.tagVisible)).toEqual([true, true, true, false, true, true])
  })
})
