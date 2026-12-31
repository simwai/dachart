import { describe, expect, it } from "vitest"

import { anchoredPanelShiftPx } from "../apps/web/src/pine/anchored-panel.js"

describe("anchoredPanelShiftPx", () => {
  it("leaves a panel that fits where it hangs", () => {
    // Desktop status bar: the trigger sits at the row's right end,
    // so the right-anchored panel starts well inside the viewport.
    expect(
      anchoredPanelShiftPx({
        anchorEdgePx: 1180,
        panelWidthPx: 208,
        viewportWidthPx: 1200,
        marginPx: 8,
      }),
    ).toBe(0)
  })

  it("moves the panel right when its trigger hugs the left edge", () => {
    // Phone status bar: the wrapped row puts the trigger at the
    // start, and the end-anchored panel would begin off-screen.
    const shift = anchoredPanelShiftPx({
      anchorEdgePx: 196,
      panelWidthPx: 208,
      viewportWidthPx: 360,
      marginPx: 8,
    })
    expect(shift).toBe(20)
    expect(196 - 208 + shift).toBe(8)
  })

  it("never pushes the panel past the far edge", () => {
    const shift = anchoredPanelShiftPx({
      anchorEdgePx: 352,
      panelWidthPx: 208,
      viewportWidthPx: 360,
      marginPx: 8,
    })
    expect(shift).toBe(0)
    expect(352 - 208 + shift + 208).toBe(360 - 8)
  })

  it("keeps the near margin when the panel is wider than the viewport", () => {
    const shift = anchoredPanelShiftPx({
      anchorEdgePx: 180,
      panelWidthPx: 208,
      viewportWidthPx: 200,
      marginPx: 8,
    })
    expect(180 - 208 + shift).toBe(8)
  })
})
