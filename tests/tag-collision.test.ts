import { describe, expect, it } from "vitest"

import { placeTags, type TagBox } from "../src/web/pine/tag-collision.js"

function box(left: number, top: number, width = 60, height = 16): TagBox {
  return { left, top, width, height }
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
})
