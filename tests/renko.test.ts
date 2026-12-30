import { describe, expect, it } from "vitest"

import type { Candle } from "../src/shared/candle.js"
import { buildRenkoBricks, defaultRenkoBoxSize } from "../src/shared/renko.js"

function bar(index: number, close: number): Candle {
  return {
    timeMs: index * 60_000,
    open: close,
    high: close,
    low: close,
    close,
    volume: 10,
    symbolId: "BTCUSDT",
    timeframe: "1m",
    source: "bybit",
  }
}

describe("buildRenkoBricks", () => {
  it("emits one brick per full box travelled, anchored on a box multiple", () => {
    // Anchor close 100 -> grid level 100; closes 101, 102.5, 102.6
    // with box 1: bricks close at 101 and 102.
    const bricks = buildRenkoBricks([bar(0, 100), bar(1, 101), bar(2, 102.5), bar(3, 102.6)], 1)
    expect(bricks.map((brick) => [brick.open, brick.close])).toEqual([
      [100, 101],
      [101, 102],
    ])
  })

  it("needs two boxes for the first reversal brick, one after that", () => {
    const closes = [100, 101, 102, 100.5, 99.5, 98.6]
    const bricks = buildRenkoBricks(
      closes.map((close, i) => bar(i, close)),
      1,
    )
    // Up to 102; 100.5 is only 1.5 boxes back (no brick); 99.5 is 2.5
    // back: one reversal brick [101, 100]; 98.6 continues to [100, 99].
    expect(bricks.map((brick) => [brick.open, brick.close])).toEqual([
      [100, 101],
      [101, 102],
      [101, 100],
      [100, 99],
    ])
  })

  it("spreads several bricks from one bar inside that bar's interval", () => {
    const bricks = buildRenkoBricks([bar(0, 100), bar(1, 103)], 1)
    expect(bricks).toHaveLength(3)
    const times = bricks.map((brick) => brick.timeMs)
    expect(times[0]).toBe(60_000)
    expect(times[1]).toBe(80_000)
    expect(times[2]).toBe(100_000)
    // Strictly increasing and inside the source bar's own minute.
    expect(times.every((time, i) => i === 0 || time > (times[i - 1] ?? 0))).toBe(true)
    expect(times.every((time) => time >= 60_000 && time < 120_000)).toBe(true)
  })

  it("returns nothing for an empty series or a non-positive box", () => {
    expect(buildRenkoBricks([], 1)).toEqual([])
    expect(buildRenkoBricks([bar(0, 100)], 0)).toEqual([])
  })
})

describe("defaultRenkoBoxSize", () => {
  it("is 1% of the last close at two significant digits", () => {
    expect(defaultRenkoBoxSize(67_432)).toBe(670)
    expect(defaultRenkoBoxSize(100)).toBe(1)
    expect(defaultRenkoBoxSize(0.5)).toBeCloseTo(0.005, 10)
  })
})
