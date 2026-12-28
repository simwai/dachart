import assert from "node:assert/strict"
import { Buffer } from "node:buffer"
import { describe, it } from "node:test"

import { exportChartScreenshotInputSchema } from "../dist/schemas.js"
import { defaultScreenshotFilename, readPngDimensions } from "../dist/screenshot.js"

describe("exportChartScreenshotInputSchema", () => {
  it("defaults the viewport to desktop", () => {
    const parsed = exportChartScreenshotInputSchema.parse({ layoutId: "45" })
    assert.equal(parsed.layoutId, "45")
    assert.equal(parsed.viewport, "desktop")
    assert.equal(parsed.filename, undefined)
  })

  it("accepts the phone viewport and a bare png filename", () => {
    const parsed = exportChartScreenshotInputSchema.parse({
      layoutId: "45",
      viewport: "phone",
      filename: "ace-desktop_01.png",
    })
    assert.equal(parsed.viewport, "phone")
    assert.equal(parsed.filename, "ace-desktop_01.png")
  })

  it("rejects an unknown viewport", () => {
    assert.equal(
      exportChartScreenshotInputSchema.safeParse({ layoutId: "45", viewport: "tablet" }).success,
      false,
    )
  })

  it("rejects filenames that carry a path or a foreign extension", () => {
    for (const filename of ["../escape.png", "nested/name.png", "chart.jpg", ".png", "no-ext"]) {
      assert.equal(
        exportChartScreenshotInputSchema.safeParse({ layoutId: "45", filename }).success,
        false,
        filename,
      )
    }
  })

  it("rejects an empty layout id", () => {
    assert.equal(exportChartScreenshotInputSchema.safeParse({ layoutId: "" }).success, false)
  })
})

describe("readPngDimensions", () => {
  it("reads width and height from the IHDR header", () => {
    const header = Buffer.alloc(24)
    Buffer.from("89504e470d0a1a0a", "hex").copy(header, 0)
    header.writeUInt32BE(1280, 16)
    header.writeUInt32BE(800, 20)
    assert.deepEqual(readPngDimensions(header), { width: 1280, height: 800 })
  })

  it("rejects a non-PNG buffer", () => {
    assert.throws(() => readPngDimensions(Buffer.from("not a png at all........")))
  })
})

describe("defaultScreenshotFilename", () => {
  it("carries layout, viewport and a zero-padded stamp", () => {
    const now = new Date(2026, 11, 28, 7, 5, 9)
    assert.equal(
      defaultScreenshotFilename("45", "phone", now),
      "layout-45-phone-20261228-070509.png",
    )
  })
})
