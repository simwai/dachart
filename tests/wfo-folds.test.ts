import { describe, expect, it } from "vitest"

import { type PineCandle } from "../packages/shared/src/pine-candle.js"
import { buildFolds } from "../packages/shared/src/wfo.js"

const DAY_MS = 86_400_000
const START_MS = Date.UTC(2024, 0, 1)

// WFO-FIX-1's candle axis: 400 daily bars, bar 0 = 2024-01-01 UTC,
// bar 399 = 2025-02-03 UTC. The price path only needs to be
// deterministic here; the run-level fixture lives in wfo-run.test.ts.
function dailyCandles(count: number): PineCandle[] {
  return Array.from({ length: count }, (_, i) => {
    const close = 100 + 20 * Math.sin(i / 25) + i * 0.02
    return {
      time: START_MS + i * DAY_MS,
      open: close,
      high: close * 1.01,
      low: close * 0.99,
      close,
      volume: 1_000,
    }
  })
}

describe("buildFolds (expanding, calendar boundaries)", () => {
  it("produces the fixture's three folds with a partial final fold", () => {
    const built = buildFolds(dailyCandles(400), "quarter", 6)
    expect(built.status).toBe("ok")
    if (built.status !== "ok") {
      return
    }
    expect(built.folds).toHaveLength(3)
    const [first, second, third] = built.folds
    expect(first).toMatchObject({
      index: 0,
      trainStartMs: START_MS,
      boundaryMs: Date.UTC(2024, 6, 1),
      trainBarCount: 182,
      oosBarCount: 92,
      oosEndExclusiveMs: Date.UTC(2024, 9, 1),
      oosLastBarMs: START_MS + 273 * DAY_MS,
      partial: false,
    })
    expect(second).toMatchObject({
      index: 1,
      boundaryMs: Date.UTC(2024, 9, 1),
      trainBarCount: 274,
      oosBarCount: 92,
      oosEndExclusiveMs: Date.UTC(2025, 0, 1),
      partial: false,
    })
    expect(third).toMatchObject({
      index: 2,
      boundaryMs: Date.UTC(2025, 0, 1),
      trainBarCount: 366,
      oosBarCount: 34,
      oosLastBarMs: START_MS + 399 * DAY_MS,
      partial: true,
    })
    expect(built.droppedTail).toBe(false)
  })

  it("expands: every fold trains from the series start and folds chain", () => {
    const built = buildFolds(dailyCandles(400), "month", 3)
    expect(built.status).toBe("ok")
    if (built.status !== "ok") {
      return
    }
    expect(built.folds.length).toBeGreaterThan(3)
    for (const fold of built.folds) {
      expect(fold.trainStartMs).toBe(START_MS)
    }
    for (let i = 1; i < built.folds.length; i += 1) {
      expect(built.folds[i]?.boundaryMs).toBe(built.folds[i - 1]?.oosEndExclusiveMs)
      expect(built.folds[i]?.trainBarCount).toBeGreaterThan(built.folds[i - 1]?.trainBarCount ?? 0)
    }
  })

  it("refuses a series too short for the minimum train plus one step", () => {
    const built = buildFolds(dailyCandles(100), "quarter", 6)
    expect(built.status).toBe("too-short")
    if (built.status === "too-short") {
      expect(built.neededMonths).toBe(9)
      expect(built.spanMonths).toBeGreaterThan(0)
    }
  })

  it("refuses an empty series", () => {
    expect(buildFolds([], "month", 6)).toEqual({
      status: "too-short",
      spanMonths: 0,
      neededMonths: 6,
    })
  })
})
