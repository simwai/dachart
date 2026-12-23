// Verification floor for the Heikin Ashi transform: hand-computed values
// for a three-bar series, plus the identity fields the chart layer relies on.

import { describe, expect, it } from "vitest";

import type { Candle } from "../src/shared/candle.js";
import { toHeikinAshi } from "../src/shared/heikin-ashi.js";

function candle(timeMs: number, open: number, high: number, low: number, close: number): Candle {
  return {
    timeMs,
    open,
    high,
    low,
    close,
    volume: 10,
    symbolId: "BTCUSDT",
    timeframe: "1h",
    source: "bybit",
  };
}

describe("toHeikinAshi", () => {
  it("matches the hand-computed series", () => {
    // Arrange
    const series = [
      candle(1_000, 100, 110, 95, 105),
      candle(2_000, 106, 112, 100, 102),
      candle(3_000, 103, 108, 99, 107),
    ];

    // Act
    const result = toHeikinAshi(series);

    // Assert -- bar 1: open (100+105)/2, close (100+110+95+105)/4
    expect(result[0]).toMatchObject({ open: 102.5, close: 102.5, high: 110, low: 95 });
    // Bar 2: open (102.5+102.5)/2, close (106+112+100+102)/4
    expect(result[1]).toMatchObject({ open: 102.5, close: 105, high: 112, low: 100 });
    // Bar 3: open (102.5+105)/2, close (103+108+99+107)/4
    expect(result[2]).toMatchObject({ open: 103.75, close: 104.25, high: 108, low: 99 });
  });

  it("keeps identity fields and handles the empty series", () => {
    expect(toHeikinAshi([])).toEqual([]);
    const [only] = toHeikinAshi([candle(5_000, 10, 12, 9, 11)]);
    expect(only).toMatchObject({
      timeMs: 5_000,
      volume: 10,
      symbolId: "BTCUSDT",
      timeframe: "1h",
      source: "bybit",
    });
  });
});
