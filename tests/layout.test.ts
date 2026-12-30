import { describe, expect, it } from "vitest"

import {
  defaultLayoutState,
  gridColumns,
  LEGACY_STUDY_ID,
  panelStudyCount,
  parseLayoutState,
  parsePaneState,
  studiesOfPane,
  studiesWithoutInstance,
  type PaneState,
  type PaneStudyInstance,
} from "../packages/shared/src/layout.js"

describe("parsePaneState", () => {
  it("accepts a crypto pane and a stock pane", () => {
    expect(
      parsePaneState({
        symbolId: "ETHUSDT",
        source: "bybit",
        timeframe: "4h",
        chartType: "heikin-ashi",
      }),
    ).toEqual({ symbolId: "ETHUSDT", source: "bybit", timeframe: "4h", chartType: "heikin-ashi" })
    expect(
      parsePaneState({
        symbolId: "SAP.DE",
        source: "yahoo",
        timeframe: "1d",
        chartType: "candles",
      }),
    ).toEqual({ symbolId: "SAP.DE", source: "yahoo", timeframe: "1d", chartType: "candles" })
  })

  it("accepts a stock pane on a served intraday timeframe", () => {
    expect(
      parsePaneState({ symbolId: "AAPL", source: "yahoo", timeframe: "1h", chartType: "candles" }),
    ).toEqual({ symbolId: "AAPL", source: "yahoo", timeframe: "1h", chartType: "candles" })
    expect(
      parsePaneState({ symbolId: "AAPL", source: "yahoo", timeframe: "1m", chartType: "candles" }),
    ).toEqual({ symbolId: "AAPL", source: "yahoo", timeframe: "1m", chartType: "candles" })
  })

  it("rejects a stock pane on a timeframe outside the ladder and an unknown chart type", () => {
    expect(
      parsePaneState({ symbolId: "AAPL", source: "yahoo", timeframe: "7m", chartType: "candles" }),
    ).toBeUndefined()
    expect(
      parsePaneState({ symbolId: "BTCUSDT", source: "bybit", timeframe: "1h", chartType: "line" }),
    ).toBeUndefined()
  })

  it("rejects malformed symbol ids and foreign shapes", () => {
    expect(
      parsePaneState({
        symbolId: "btc usdt",
        source: "bybit",
        timeframe: "1h",
        chartType: "candles",
      }),
    ).toBeUndefined()
    expect(parsePaneState(null)).toBeUndefined()
    expect(parsePaneState("BTCUSDT")).toBeUndefined()
  })
})

describe("parseLayoutState", () => {
  it("accepts the default layout and rejects empty or oversized pane lists", () => {
    expect(parseLayoutState(defaultLayoutState())).toEqual(defaultLayoutState())
    expect(parseLayoutState({ panes: [] })).toBeUndefined()
    const five = {
      panes: Array.from({ length: 5 }, () => ({
        symbolId: "BTCUSDT",
        source: "bybit",
        timeframe: "1m",
        chartType: "candles",
      })),
    }
    expect(parseLayoutState(five)).toBeUndefined()
    expect(parseLayoutState({ panes: [{ symbolId: "BTCUSDT" }] })).toBeUndefined()
  })
})

describe("gridColumns", () => {
  it("maps pane counts onto the grid", () => {
    expect(gridColumns(1)).toBe(1)
    expect(gridColumns(2)).toBe(2)
    expect(gridColumns(3)).toBe(2)
    expect(gridColumns(4)).toBe(2)
  })
})

const BASE_PANE: PaneState = {
  symbolId: "BTCUSDT",
  source: "bybit",
  timeframe: "1m",
  chartType: "candles",
}

describe("study instances", () => {
  it("loads a legacy singular-study layout losslessly as one instance", () => {
    const parsed = parseLayoutState({
      panes: [
        {
          ...BASE_PANE,
          study: { name: "RSI", source: "src", inputs: { input_0: 21 } },
        },
      ],
    })
    expect(parsed).toBeDefined()
    const pane = parsed?.panes[0]
    expect(pane).toBeDefined()
    if (pane) {
      const studies = studiesOfPane(pane)
      expect(studies).toHaveLength(1)
      expect(studies[0]).toMatchObject({
        id: LEGACY_STUDY_ID,
        name: "RSI",
        source: "src",
        inputs: { input_0: 21 },
      })
    }
  })

  it("parses a multi-instance pane with distinct ids and per-instance inputs", () => {
    const parsed = parsePaneState({
      ...BASE_PANE,
      studies: [
        { id: "a", name: "RSI", source: "src", inputs: { input_0: 10 }, overlay: false },
        { id: "b", name: "RSI", source: "src", inputs: { input_0: 30 }, overlay: false },
        { id: "c", name: "EMA", source: "src2", overlay: true },
      ],
      stackOrder: ["main", "b", "a", "c"],
    })
    expect(parsed).toBeDefined()
    if (parsed) {
      const studies = studiesOfPane(parsed)
      expect(studies.map((study) => study.id)).toEqual(["a", "b", "c"])
      expect(studies[0]?.inputs).toEqual({ input_0: 10 })
      expect(studies[1]?.inputs).toEqual({ input_0: 30 })
      expect(parsed.stackOrder).toEqual(["main", "b", "a", "c"])
    }
  })

  it("loads a layout written when the order-labels choice existed, dropping the dead field", () => {
    const parsed = parsePaneState({
      ...BASE_PANE,
      studies: [
        { id: "a", name: "Strat", source: "s", showOrderLabels: false },
        { id: "b", name: "RSI", source: "s" },
      ],
    })
    expect(parsed).toBeDefined()
    if (parsed) {
      const studies = studiesOfPane(parsed)
      expect(studies.map((study) => study.id)).toEqual(["a", "b"])
      expect(studies[0]).not.toHaveProperty("showOrderLabels")
    }
  })

  it("round-trips the per-instance eye state, absent stays absent (visible)", () => {
    const parsed = parsePaneState({
      ...BASE_PANE,
      studies: [
        { id: "a", name: "Strat", source: "s", hidden: true },
        { id: "b", name: "RSI", source: "s", hidden: false },
        { id: "c", name: "EMA", source: "s" },
      ],
    })
    expect(parsed).toBeDefined()
    if (parsed) {
      const studies = studiesOfPane(parsed)
      expect(studies[0]?.hidden).toBe(true)
      expect(studies[1]?.hidden).toBe(false)
      expect(studies[2]?.hidden).toBeUndefined()
    }
  })

  it("round-trips the per-instance markers choice, absent stays absent (visible)", () => {
    const parsed = parsePaneState({
      ...BASE_PANE,
      studies: [
        { id: "a", name: "Strat", source: "s", hideMarkers: true },
        { id: "b", name: "Strat", source: "s", hideMarkers: false },
        { id: "c", name: "RSI", source: "s" },
      ],
    })
    expect(parsed).toBeDefined()
    if (parsed) {
      const studies = studiesOfPane(parsed)
      expect(studies[0]?.hideMarkers).toBe(true)
      expect(studies[1]?.hideMarkers).toBe(false)
      expect(studies[2]?.hideMarkers).toBeUndefined()
    }
  })

  it("counts only panel studies toward the cap", () => {
    const pane: PaneState = {
      ...BASE_PANE,
      studies: [
        { id: "a", name: "RSI", source: "s", overlay: false },
        { id: "b", name: "MACD", source: "s" },
        { id: "c", name: "EMA", source: "s", overlay: true },
      ],
    }
    // An instance whose placement was never learned counts as panel.
    expect(panelStudyCount(studiesOfPane(pane))).toBe(2)
    expect(panelStudyCount([])).toBe(0)
    expect(studiesOfPane(BASE_PANE)).toEqual([])
  })
})

describe("studiesWithoutInstance", () => {
  const STUDIES: PaneStudyInstance[] = [
    { id: "a", name: "RSI", source: "s", inputs: { input_0: 10 }, overlay: false },
    { id: "b", name: "RSI", source: "s", inputs: { input_0: 30 }, overlay: false },
    { id: "c", name: "EMA", source: "s2", overlay: true },
  ]

  it("removes exactly the named instance and keeps the rest in order", () => {
    const result = studiesWithoutInstance(STUDIES, "a")
    expect(result.map((study) => study.id)).toEqual(["b", "c"])
    expect(result[0]?.inputs).toEqual({ input_0: 30 })
  })

  it("removes one of two instances of the same script, not both", () => {
    const result = studiesWithoutInstance(STUDIES, "b")
    expect(result.map((study) => study.id)).toEqual(["a", "c"])
    expect(result[0]?.inputs).toEqual({ input_0: 10 })
  })

  it("removes an id-less instance through the legacy id", () => {
    const result = studiesWithoutInstance([{ name: "RSI", source: "s" }], LEGACY_STUDY_ID)
    expect(result).toEqual([])
  })

  it("gives duplicate id-less entries distinct resolved ids", () => {
    const pane: PaneState = {
      ...BASE_PANE,
      studies: [
        { name: "RSI", source: "s", inputs: { input_0: 10 } },
        { name: "RSI", source: "s", inputs: { input_0: 30 } },
        { name: "RSI", source: "s", inputs: { input_0: 50 } },
      ],
    }
    const ids = studiesOfPane(pane).map((study) => study.id)
    expect(new Set(ids).size).toBe(3)
    expect(ids[0]).toBe(LEGACY_STUDY_ID)
    expect(ids[1]).toBe(`${LEGACY_STUDY_ID}-RSI`)
  })

  it("removing one id-less namesake keeps the others", () => {
    const raw = [
      { name: "RSI", source: "s", inputs: { input_0: 10 } },
      { name: "RSI", source: "s", inputs: { input_0: 30 } },
      { name: "EMA", source: "s2" },
    ]
    const resolved = studiesOfPane({ ...BASE_PANE, studies: raw })
    const second = resolved[1]
    expect(second).toBeDefined()
    if (!second) {
      return
    }
    // The raw stored list is what removal paths filter; the resolved
    // id of the second entry must remove exactly that entry.
    const result = studiesWithoutInstance(raw, second.id)
    expect(result).toHaveLength(2)
    expect(result[0]?.inputs).toEqual({ input_0: 10 })
    expect(result[1]?.name).toBe("EMA")
    const first = resolved[0]
    expect(first).toBeDefined()
    if (!first) {
      return
    }
    const withoutFirst = studiesWithoutInstance(raw, first.id)
    expect(withoutFirst).toHaveLength(2)
    expect(withoutFirst[0]?.inputs).toEqual({ input_0: 30 })
  })

  it("leaves the list untouched for an unknown id", () => {
    expect(studiesWithoutInstance(STUDIES, "missing")).toEqual(STUDIES)
    expect(studiesWithoutInstance([], "a")).toEqual([])
  })

  it("returns copies, not the stored objects", () => {
    const result = studiesWithoutInstance(STUDIES, "c")
    expect(result).toHaveLength(2)
    expect(result[0]).toEqual(STUDIES[0])
    expect(result[0]).not.toBe(STUDIES[0])
  })
})
