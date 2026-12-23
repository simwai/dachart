// Verification floor for the layout contract: the boundary validation the
// API and the web stores share, and the grid rule the chart view renders by.

import { describe, expect, it } from "vitest";

import {
  defaultLayoutState,
  gridColumns,
  parseLayoutState,
  parsePaneState,
} from "../src/shared/layout.js";

describe("parsePaneState", () => {
  it("accepts a crypto pane and a stock pane", () => {
    expect(
      parsePaneState({
        symbolId: "ETHUSDT",
        source: "bybit",
        timeframe: "4h",
        chartType: "heikin-ashi",
      }),
    ).toEqual({ symbolId: "ETHUSDT", source: "bybit", timeframe: "4h", chartType: "heikin-ashi" });
    expect(
      parsePaneState({
        symbolId: "SAP.DE",
        source: "yahoo",
        timeframe: "1d",
        chartType: "candles",
      }),
    ).toEqual({ symbolId: "SAP.DE", source: "yahoo", timeframe: "1d", chartType: "candles" });
  });

  it("rejects a stock pane on a crypto timeframe and an unknown chart type", () => {
    expect(
      parsePaneState({ symbolId: "AAPL", source: "yahoo", timeframe: "1h", chartType: "candles" }),
    ).toBeUndefined();
    expect(
      parsePaneState({ symbolId: "BTCUSDT", source: "bybit", timeframe: "1h", chartType: "line" }),
    ).toBeUndefined();
  });

  it("rejects malformed symbol ids and foreign shapes", () => {
    expect(
      parsePaneState({
        symbolId: "btc usdt",
        source: "bybit",
        timeframe: "1h",
        chartType: "candles",
      }),
    ).toBeUndefined();
    expect(parsePaneState(null)).toBeUndefined();
    expect(parsePaneState("BTCUSDT")).toBeUndefined();
  });
});

describe("parseLayoutState", () => {
  it("accepts the default layout and rejects empty or oversized pane lists", () => {
    expect(parseLayoutState(defaultLayoutState())).toEqual(defaultLayoutState());
    expect(parseLayoutState({ panes: [] })).toBeUndefined();
    const five = {
      panes: Array.from({ length: 5 }, () => ({
        symbolId: "BTCUSDT",
        source: "bybit",
        timeframe: "1m",
        chartType: "candles",
      })),
    };
    expect(parseLayoutState(five)).toBeUndefined();
    expect(parseLayoutState({ panes: [{ symbolId: "BTCUSDT" }] })).toBeUndefined();
  });
});

describe("gridColumns", () => {
  it("maps pane counts onto the grid", () => {
    expect(gridColumns(1)).toBe(1);
    expect(gridColumns(2)).toBe(2);
    expect(gridColumns(3)).toBe(2);
    expect(gridColumns(4)).toBe(2);
  });
});
