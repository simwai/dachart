import { describe, expect, it } from "vitest"

import {
  clampEditorDockHeightPx,
  EDITOR_DOCK_DEFAULT_HEIGHT_PX,
  EDITOR_DOCK_MAX_HEIGHT_PX,
  EDITOR_DOCK_MIN_CHART_HEIGHT_PX,
  EDITOR_DOCK_MIN_HEIGHT_PX,
  editorDockDragMaxPx,
} from "../apps/web/src/pine/editor-dock-height.js"

describe("clampEditorDockHeightPx", () => {
  it("keeps a height inside the bounds untouched", () => {
    expect(clampEditorDockHeightPx(EDITOR_DOCK_DEFAULT_HEIGHT_PX)).toBe(
      EDITOR_DOCK_DEFAULT_HEIGHT_PX,
    )
    expect(clampEditorDockHeightPx(500, 700)).toBe(500)
  })

  it("floors the drag at the smallest usable code area", () => {
    // Regression: the dock used to have no drag at all; the floor is
    // what keeps a downward fling from stranding the editor as a
    // sliver with no way to read the script.
    expect(clampEditorDockHeightPx(0)).toBe(EDITOR_DOCK_MIN_HEIGHT_PX)
    expect(clampEditorDockHeightPx(80, 700)).toBe(EDITOR_DOCK_MIN_HEIGHT_PX)
  })

  it("caps the drag at the given cap and never above the stored ceiling", () => {
    expect(clampEditorDockHeightPx(900, 700)).toBe(700)
    expect(clampEditorDockHeightPx(10_000)).toBe(EDITOR_DOCK_MAX_HEIGHT_PX)
    expect(clampEditorDockHeightPx(10_000, 10_000)).toBe(EDITOR_DOCK_MAX_HEIGHT_PX)
  })

  it("keeps the floor reachable when the cap sits below it", () => {
    expect(clampEditorDockHeightPx(0, 20)).toBe(EDITOR_DOCK_MIN_HEIGHT_PX)
  })
})

describe("editorDockDragMaxPx", () => {
  it("lets the editor grow by what the chart can give up", () => {
    // Chart 600 tall, editor starting at the default: the chart
    // keeps its 160 minimum, so the editor may gain 440.
    expect(editorDockDragMaxPx(EDITOR_DOCK_DEFAULT_HEIGHT_PX, 600)).toBe(
      EDITOR_DOCK_DEFAULT_HEIGHT_PX + (600 - EDITOR_DOCK_MIN_CHART_HEIGHT_PX),
    )
  })

  it("leaves no room to grow when the chart is already at its minimum", () => {
    expect(editorDockDragMaxPx(280, EDITOR_DOCK_MIN_CHART_HEIGHT_PX)).toBe(280)
    expect(editorDockDragMaxPx(280, 100)).toBe(280)
  })
})
