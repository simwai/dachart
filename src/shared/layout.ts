// Layout state: the persisted shape of a multi-chart layout.
// A layout is an ordered list of panes; the grid arrangement derives from
// the pane count. This module is the one definition the API boundary, the
// server services, and the web stores all validate against.

import { z } from "zod";

import {
  candleSourceSchema,
  CRYPTO_TIMEFRAMES,
  STOCK_TIMEFRAME,
  SYMBOL_ID_PATTERN,
} from "./candle.js";

export const MAX_PANES = 4;

export const chartTypeSchema = z.enum(["candles", "heikin-ashi"]);

export type ChartType = z.infer<typeof chartTypeSchema>;

export const paneStateSchema = z
  .object({
    symbolId: z.string().regex(SYMBOL_ID_PATTERN),
    source: candleSourceSchema,
    timeframe: z.string(),
    chartType: chartTypeSchema,
  })
  .superRefine((pane, ctx) => {
    // Stocks serve exactly one timeframe; crypto serves the frozen set.
    if (pane.source === "yahoo" && pane.timeframe !== STOCK_TIMEFRAME) {
      ctx.addIssue({
        code: "custom",
        message: `Stock panes use the ${STOCK_TIMEFRAME} timeframe.`,
        path: ["timeframe"],
      });
    }
    if (pane.source === "bybit" && !CRYPTO_TIMEFRAMES.includes(pane.timeframe)) {
      ctx.addIssue({
        code: "custom",
        message: "The timeframe is not served for crypto symbols.",
        path: ["timeframe"],
      });
    }
  });

export type PaneState = z.infer<typeof paneStateSchema>;

// The public type keeps its readonly array (the web stores hold layout
// states as readonly data); the schema output is assignable to it, and the
// parse function below is type-checked against it, so the two cannot drift.
export interface LayoutState {
  readonly panes: readonly PaneState[];
}

export const layoutStateSchema = z.object({
  panes: z.array(paneStateSchema).min(1).max(MAX_PANES),
});

/** Narrow an unknown value into a valid pane; undefined when it is not one. */
export function parsePaneState(value: unknown): PaneState | undefined {
  const parsed = paneStateSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** Narrow an unknown value into a valid layout state (1..MAX_PANES panes). */
export function parseLayoutState(value: unknown): LayoutState | undefined {
  const parsed = layoutStateSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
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
