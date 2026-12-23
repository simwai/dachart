// Layout state: the persisted shape of a multi-chart layout.
// A layout is an ordered list of panes; the grid arrangement derives from
// the pane count. This module is the one definition the API boundary, the
// server services, and the web stores all validate against.

import {
  CRYPTO_TIMEFRAMES,
  STOCK_TIMEFRAME,
  SYMBOL_ID_PATTERN,
  type CandleSource,
} from "./candle.js";

export type ChartType = "candles" | "heikin-ashi";

export interface PaneState {
  readonly symbolId: string;
  readonly source: CandleSource;
  readonly timeframe: string;
  readonly chartType: ChartType;
}

export interface LayoutState {
  readonly panes: readonly PaneState[];
}

export const MAX_PANES = 4;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isCandleSource(value: unknown): value is CandleSource {
  return value === "bybit" || value === "yahoo";
}

function isChartType(value: unknown): value is ChartType {
  return value === "candles" || value === "heikin-ashi";
}

/** Narrow an unknown value into a valid pane; undefined when it is not one. */
export function parsePaneState(value: unknown): PaneState | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const symbolId = value["symbolId"];
  const source = value["source"];
  const timeframe = value["timeframe"];
  const chartType = value["chartType"];
  if (typeof symbolId !== "string" || !SYMBOL_ID_PATTERN.test(symbolId)) {
    return undefined;
  }
  if (!isCandleSource(source) || !isChartType(chartType)) {
    return undefined;
  }
  if (typeof timeframe !== "string") {
    return undefined;
  }
  // Stocks serve exactly one timeframe; crypto serves the frozen set.
  if (source === "yahoo" && timeframe !== STOCK_TIMEFRAME) {
    return undefined;
  }
  if (source === "bybit" && !CRYPTO_TIMEFRAMES.includes(timeframe)) {
    return undefined;
  }
  return { symbolId, source, timeframe, chartType };
}

/** Narrow an unknown value into a valid layout state (1..MAX_PANES panes). */
export function parseLayoutState(value: unknown): LayoutState | undefined {
  if (!isRecord(value) || !Array.isArray(value["panes"])) {
    return undefined;
  }
  const rawPanes: unknown[] = value["panes"];
  if (rawPanes.length < 1 || rawPanes.length > MAX_PANES) {
    return undefined;
  }
  const panes: PaneState[] = [];
  for (const raw of rawPanes) {
    const pane = parsePaneState(raw);
    if (!pane) {
      return undefined;
    }
    panes.push(pane);
  }
  return { panes };
}

/** Grid columns for a pane count: 1 -> 1, everything above -> 2. */
export function gridColumns(paneCount: number): number {
  return paneCount <= 1 ? 1 : 2;
}

/** The layout a new account starts with (the two Phase 1 panels). */
export function defaultLayoutState(): LayoutState {
  return {
    panes: [
      { symbolId: "BTCUSDT", source: "bybit", timeframe: "1m", chartType: "candles" },
      { symbolId: "AAPL", source: "yahoo", timeframe: STOCK_TIMEFRAME, chartType: "candles" },
    ],
  };
}
