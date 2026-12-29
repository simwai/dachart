import { describe, expect, it } from "vitest"

import type {
  PineCandle,
  PineDrawingView,
  PineOpenPositionView,
  PineRunResult,
  PineTradeView,
} from "../src/shared/pine.js"
import {
  buildTradeMarkers,
  compactExitLabel,
  SMOOTHED_CLOSE_LENGTH,
} from "../src/web/pine/trade-markers.js"

function trade(overrides: Partial<PineTradeView> = {}): PineTradeView {
  return {
    id: "t-1",
    direction: "long",
    entryTimeMs: 1_000,
    entryPrice: 100,
    exitTimeMs: 2_000,
    exitPrice: 110,
    qty: 1,
    pnl: 10,
    ...overrides,
  }
}

function candle(time: number, close: number): PineCandle {
  return { time, open: close, high: close, low: close, close, volume: 1 }
}

// Closes 100 / 110 / 120: the smoothed anchors are the partial-window
// means 100, 105 and 110 at the three bars.
const CANDLES: readonly PineCandle[] = [candle(1_000, 100), candle(2_000, 110), candle(3_000, 120)]

function labelDrawing(bar: number, text: string): PineDrawingView {
  return { id: `label-${bar}`, kind: "label", bar, props: { x: bar, text } }
}

function result(
  trades: readonly PineTradeView[],
  openPosition?: PineOpenPositionView,
  kind: "strategy" | "study" = "strategy",
  drawings: readonly PineDrawingView[] = [],
): PineRunResult {
  return {
    protocolVersion: 1,
    meta: { kind, title: "Fixture", overlay: true },
    inputs: [],
    properties: [],
    series: [],
    fills: [],
    drawings,
    drawingsTotal: 0,
    drawingsCapped: false,
    tables: [],
    trades,
    openPosition,
    summary: undefined,
    equity: [],
    errors: [],
    warnings: [],
    logs: [],
    logsTotal: 0,
    logsCapped: false,
    barsProcessed: 0,
    elapsedMs: 0,
  }
}

describe("buildTradeMarkers", () => {
  it("marks nothing for a non-strategy run", () => {
    expect(buildTradeMarkers(result([trade()], undefined, "study"))).toEqual([])
  })

  it("floats a long entry as an up arrow under the smoothed close, naming the entry", () => {
    const [entry] = buildTradeMarkers(result([trade({ entryId: "Breakout" })]), {
      candles: CANDLES,
    })
    expect(entry).toMatchObject({
      timeMs: 1_000,
      anchorPrice: 100,
      placement: "below",
      shape: "arrowUp",
      color: "#68df99",
      text: "Breakout",
    })
  })

  it("marks a long exit as a mint circle above the smoothed close, on the side opposite its entry, naming the close and its P&L", () => {
    const [, exit] = buildTradeMarkers(result([trade({ pnl: 25.5 })]), {
      candles: CANDLES,
      showExitLabels: true,
    })
    expect(exit).toMatchObject({
      timeMs: 2_000,
      anchorPrice: 105,
      placement: "above",
      shape: "circle",
      color: "#abedc6",
      text: "Close Long (+25.50)",
    })
  })

  it("uses the exit id when the strategy names one, and signs a losing P&L", () => {
    const [, exit] = buildTradeMarkers(result([trade({ exitId: "Stop Loss", pnl: -40 })]), {
      candles: CANDLES,
      showExitLabels: true,
    })
    expect(exit).toMatchObject({ shape: "circle", text: "Stop Loss (-40.00)" })
  })

  it("hides the exit tags by default while the entry tags stay", () => {
    const [entry, exit] = buildTradeMarkers(result([trade({ entryId: "Breakout", pnl: 25.5 })]), {
      candles: CANDLES,
    })
    expect(entry?.text).toBe("Breakout")
    expect(exit?.text).toBe("")
    expect(exit?.shape).toBe("circle")
  })

  it("compacts the engine's verbose close name when exit tags are shown", () => {
    const [, exit] = buildTradeMarkers(
      result([trade({ exitId: "Close entry(s) order Short", direction: "short", pnl: 143.36 })]),
      { candles: CANDLES, showExitLabels: true },
    )
    expect(exit?.text).toBe("Close Short (+143.36)")
  })

  it("mirrors the sides and colours for a short trade", () => {
    const [entry, exit] = buildTradeMarkers(result([trade({ direction: "short", pnl: -5 })]), {
      candles: CANDLES,
      showExitLabels: true,
    })
    expect(entry).toMatchObject({
      placement: "above",
      shape: "arrowDown",
      color: "#ef922e",
    })
    expect(exit).toMatchObject({
      placement: "below",
      shape: "circle",
      color: "#f2a654",
      text: "Close Short (-5.00)",
    })
  })

  it("anchors to the fill price when the run's bars are not supplied", () => {
    const [entry, exit] = buildTradeMarkers(result([trade()]))
    expect(entry?.anchorPrice).toBe(100)
    expect(exit?.anchorPrice).toBe(110)
  })

  it("slides the smoothing window once the series outgrows it", () => {
    const closes = Array.from({ length: SMOOTHED_CLOSE_LENGTH + 50 }, (_, index) =>
      candle((index + 1) * 1_000, index + 1),
    )
    const markers = buildTradeMarkers(
      result([trade({ entryTimeMs: 150_000, exitTimeMs: 150_000 })]),
      { candles: closes },
    )
    // Mean of closes 51..150 at the last bar.
    expect(markers[0]?.anchorPrice).toBeCloseTo(100.5)
  })

  it("separates a reversal's exit from the next entry on the same bar", () => {
    const markers = buildTradeMarkers(
      result([
        trade({ id: "a", entryTimeMs: 1_000, exitTimeMs: 2_000, pnl: 10 }),
        trade({
          id: "b",
          direction: "short",
          entryTimeMs: 2_000,
          exitTimeMs: 3_000,
          pnl: -2,
        }),
      ]),
      { candles: CANDLES, showExitLabels: true },
    )
    const onSharedBar = markers.filter((marker) => marker.timeMs === 2_000)
    expect(onSharedBar).toHaveLength(2)
    const [exit, entry] = onSharedBar
    expect(exit).toMatchObject({ shape: "circle", placement: "above", text: "Close Long (+10.00)" })
    expect(entry).toMatchObject({ shape: "arrowDown", placement: "above", text: "Entry" })
    expect(exit?.shape).not.toBe(entry?.shape)
    expect(exit?.color).not.toBe(entry?.color)
    expect(exit?.text).not.toBe(entry?.text)
  })

  it("keeps every glyph and blanks every text when the labels are hidden", () => {
    const fixture = result([trade({ entryId: "Breakout", exitId: "Stop Loss", pnl: -40 })], {
      size: 1,
      avgPrice: 100,
      entryTimeMs: 5_000,
    })
    const shown = buildTradeMarkers(fixture, { candles: CANDLES })
    const hidden = buildTradeMarkers(fixture, { showLabels: false, candles: CANDLES })
    expect(shown.length).toBeGreaterThan(0)
    expect(hidden).toEqual(shown.map((marker) => ({ ...marker, text: "" })))
    expect(hidden.every((marker) => marker.text === "")).toBe(true)
  })

  it("treats an absent or true option as shown", () => {
    const fixture = result([trade()])
    expect(buildTradeMarkers(fixture, {})).toEqual(buildTradeMarkers(fixture))
    expect(buildTradeMarkers(fixture, { showLabels: true })).toEqual(buildTradeMarkers(fixture))
  })

  it("drops the entry tag when the script names the entry with its own label", () => {
    const [entry, exit] = buildTradeMarkers(
      result([trade({ entryId: "Long" })], undefined, "strategy", [labelDrawing(0, "LONG ACE")]),
      { candles: CANDLES },
    )
    expect(entry).toMatchObject({ shape: "arrowUp", color: "#68df99", text: "" })
    expect(exit?.shape).toBe("circle")
  })

  it("drops the short entry tag for the script's own short label", () => {
    const [entry] = buildTradeMarkers(
      result([trade({ direction: "short", entryId: "Short" })], undefined, "strategy", [
        labelDrawing(0, "SHORT ACE"),
      ]),
      { candles: CANDLES },
    )
    expect(entry).toMatchObject({ shape: "arrowDown", text: "" })
  })

  it("keeps the entry tag when the script's label at the entry bar says something else", () => {
    const [entry] = buildTradeMarkers(
      result([trade({ entryId: "Long" })], undefined, "strategy", [
        labelDrawing(0, "Breakout zone"),
      ]),
      { candles: CANDLES },
    )
    expect(entry?.text).toBe("Long")
  })

  it("keeps the entry tag when the script names an entry on a different bar", () => {
    const [entry] = buildTradeMarkers(
      result([trade({ entryId: "Long" })], undefined, "strategy", [labelDrawing(1, "LONG ACE")]),
      { candles: CANDLES },
    )
    expect(entry?.text).toBe("Long")
  })

  it("keeps the open position's entry marker as an arrow at its bar's smoothed close", () => {
    const markers = buildTradeMarkers(
      result([], { size: -0.5, avgPrice: 100, entryTimeMs: 2_000 }),
      { candles: CANDLES },
    )
    expect(markers).toEqual([
      expect.objectContaining({
        timeMs: 2_000,
        anchorPrice: 105,
        placement: "above",
        shape: "arrowDown",
        text: "Open",
      }),
    ])
  })
})

describe("compactExitLabel", () => {
  it("shortens the engine's generated close name to side only", () => {
    expect(compactExitLabel("Close entry(s) order Long", "long")).toBe("Close Long")
    expect(compactExitLabel("Close entry(s) order Short", "short")).toBe("Close Short")
  })

  it("keeps a script's own exit name untouched", () => {
    expect(compactExitLabel("Stop Loss", "long")).toBe("Stop Loss")
    expect(compactExitLabel("TP1", "short")).toBe("TP1")
  })

  it("falls back to the side's close name when the exit is unnamed", () => {
    expect(compactExitLabel(undefined, "long")).toBe("Close Long")
    expect(compactExitLabel(undefined, "short")).toBe("Close Short")
  })
})
