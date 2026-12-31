import { describe, expect, it } from "vitest"

import {
  PANEL_MINIMIZE_SLOP_PX,
  clampPanelDragHeightPx,
  isMinimizedPanelHeight,
  panelSnapHeightPx,
  resolvePanelSnap,
} from "../apps/web/src/pine/bottom-panel-height.js"

// A phone viewport and the panel's handle bar, the two measurements
// every decision below is made from.
const VIEWPORT = 800
const HEADER = 24

describe("panelSnapHeightPx", () => {
  it("stands for the header bar, 40% and 75% of the viewport", () => {
    expect(panelSnapHeightPx("minimized", VIEWPORT, HEADER)).toBe(24)
    expect(panelSnapHeightPx("compact", VIEWPORT, HEADER)).toBe(320)
    expect(panelSnapHeightPx("expanded", VIEWPORT, HEADER)).toBe(600)
  })
})

describe("clampPanelDragHeightPx", () => {
  it("floors the drag at the header bar, so the panel can be dragged shut", () => {
    // Regression: the old sheet floored the drag at 160 px, so no
    // drag could ever take the panel below a tall strip.
    expect(clampPanelDragHeightPx(0, VIEWPORT, HEADER)).toBe(HEADER)
    expect(clampPanelDragHeightPx(60, VIEWPORT, HEADER)).toBe(60)
    expect(clampPanelDragHeightPx(159, VIEWPORT, HEADER)).toBe(159)
  })

  it("caps the drag at the expanded stop", () => {
    expect(clampPanelDragHeightPx(10_000, VIEWPORT, HEADER)).toBe(600)
  })

  it("keeps the header reachable on a viewport shorter than the stops", () => {
    expect(clampPanelDragHeightPx(0, 20, HEADER)).toBe(HEADER)
  })
})

describe("resolvePanelSnap", () => {
  it("settles a drag that ends at the header into minimized", () => {
    // Regression: the old two-stop sheet snapped every downward drag
    // back up to compact, so a minimized state was unreachable.
    expect(resolvePanelSnap(HEADER, VIEWPORT, HEADER)).toBe("minimized")
    expect(resolvePanelSnap(100, VIEWPORT, HEADER)).toBe("minimized")
  })

  it("settles heights near a stop into that stop", () => {
    expect(resolvePanelSnap(300, VIEWPORT, HEADER)).toBe("compact")
    expect(resolvePanelSnap(340, VIEWPORT, HEADER)).toBe("compact")
    expect(resolvePanelSnap(590, VIEWPORT, HEADER)).toBe("expanded")
  })

  it("breaks ties toward the lower stop", () => {
    // Exactly between minimized (24) and compact (320).
    expect(resolvePanelSnap(172, VIEWPORT, HEADER)).toBe("minimized")
    // Exactly between compact (320) and expanded (600).
    expect(resolvePanelSnap(460, VIEWPORT, HEADER)).toBe("compact")
  })
})

describe("isMinimizedPanelHeight", () => {
  it("counts the header and its landing zone as minimized", () => {
    expect(isMinimizedPanelHeight(HEADER, HEADER)).toBe(true)
    expect(isMinimizedPanelHeight(HEADER + PANEL_MINIMIZE_SLOP_PX, HEADER)).toBe(true)
    expect(isMinimizedPanelHeight(HEADER + PANEL_MINIMIZE_SLOP_PX + 1, HEADER)).toBe(false)
  })
})
