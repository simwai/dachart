import { describe, expect, it } from "vitest"

import { fullscreenBelongsTo } from "../apps/web/src/composables/use-fullscreen.js"

describe("fullscreenBelongsTo", () => {
  const target = { id: "pane-grid" } as unknown as Element
  const other = { id: "something-else" } as unknown as Element

  it("is true when the target is the document's fullscreen element", () => {
    expect(fullscreenBelongsTo(target, target)).toBe(true)
  })

  it("is false when nothing is fullscreen", () => {
    expect(fullscreenBelongsTo(null, target)).toBe(false)
  })

  it("is false when a different element is fullscreen", () => {
    expect(fullscreenBelongsTo(other, target)).toBe(false)
  })

  it("is false while the target element is not mounted yet", () => {
    expect(fullscreenBelongsTo(target, undefined)).toBe(false)
    expect(fullscreenBelongsTo(null, undefined)).toBe(false)
  })
})
