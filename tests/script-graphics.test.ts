import { describe, expect, it } from "vitest"

import type { PineDrawingView } from "../src/shared/pine.js"
import { buildGraphicsItems, pineTextSizePx } from "../src/web/pine/script-graphics.js"

describe("pineTextSizePx", () => {
  it("maps the Pine size names to small tag sizes", () => {
    // A strategy's Buy/Sell tags must stay tag-sized next to the
    // candles; the old rendering took them at the layout font size
    // and scattered them across the pane.
    expect(pineTextSizePx("tiny")).toBe(8)
    expect(pineTextSizePx("small")).toBe(9)
    expect(pineTextSizePx("normal")).toBe(10)
    expect(pineTextSizePx("large")).toBe(12)
    expect(pineTextSizePx("huge")).toBe(14)
  })

  it("falls back to the normal size for an absent or unknown name", () => {
    expect(pineTextSizePx(undefined)).toBe(10)
    expect(pineTextSizePx("enormous")).toBe(10)
  })
})

describe("buildGraphicsItems label sizes", () => {
  it("carries the script's declared size into the label item", () => {
    const drawing: PineDrawingView = {
      id: "label-1",
      kind: "label",
      bar: 0,
      props: { x: 0, y: 100, xloc: "bar_index", text: "Tag", size: "small" },
    }
    const candles = [
      { time: 1_700_000_000_000, open: 100, high: 101, low: 99, close: 100, volume: 1 },
    ]
    const build = buildGraphicsItems([drawing], [], [], candles)
    expect(build.items).toEqual([
      expect.objectContaining({ kind: "label", text: "Tag", sizePx: 9 }),
    ])
  })
})
