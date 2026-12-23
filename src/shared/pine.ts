// Pine runtime contract: the versioned message protocol between the web
// app and the Pine Web Worker, and the JSON-safe projection of the engine's
// render model that crosses it. PLAN.md froze this seam in Phase 0: the
// chart and (later) the debugger speak only this protocol to the engine.
//
// The projection deliberately carries values, not engine objects: a point
// is a number, an OHLC tuple, a colour, or null (Pine `na`), so the whole
// result survives structured clone unchanged.

/** Protocol version of the worker messages below. */
export const PINE_PROTOCOL_VERSION = 1;

/** Hard cap on script drawings rendered per run (SPEC scope). */
export const MAX_SCRIPT_DRAWINGS = 500;

/** App timeframe label -> Pine's own timeframe spelling for `setChart`. */
export function toPineTimeframe(timeframe: string): string | undefined {
  switch (timeframe) {
    case "1m":
      return "1";
    case "15m":
      return "15";
    case "1h":
      return "60";
    case "4h":
      return "240";
    case "1d":
      return "D";
    default:
      return undefined;
  }
}

/** A value an `input.*` override can carry. */
export type PineInputValue = number | string | boolean;

/** One `input.*` definition as the engine reports it after compiling. */
export interface PineInputView {
  readonly id: string;
  readonly title: string;
  /** Engine type: "integer" | "float" | "bool" | "string" | "source" | ... */
  readonly type: string;
  readonly defaultValue: PineInputValue;
  readonly currentValue: PineInputValue;
  readonly minval?: number;
  readonly maxval?: number;
  readonly step?: number;
  readonly options?: readonly PineInputValue[];
  readonly tooltip?: string;
  readonly group?: string;
}

/** An engine error anchored to a Pine source position (1-based line). */
export interface PineErrorView {
  readonly phase: "parse" | "transpile" | "runtime";
  readonly line?: number;
  /** 0-based column, as the engine reports it. */
  readonly col?: number;
  readonly message: string;
  readonly severity: "error" | "warning";
  /** 0-based bar a runtime error was raised on, when known. */
  readonly bar?: number;
}

export interface PineMetaView {
  readonly kind: "study" | "indicator" | "strategy" | "library";
  readonly title: string;
  readonly overlay: boolean;
}

/** One plotted point: a value, an OHLC tuple, a colour-only point, or na. */
export type PinePoint =
  | { readonly value: number; readonly color?: string }
  | {
      readonly open: number;
      readonly high: number;
      readonly low: number;
      readonly close: number;
      readonly color?: string;
    }
  | { readonly color: string }
  | null;

export interface PineSeriesView {
  readonly id: string;
  readonly title: string;
  readonly type: "line" | "candle" | "marker" | "arrow" | "bgcolor" | "barcolor";
  readonly pane: "main" | "sub";
  readonly color?: string;
  /** The script's plot style: "line" | "columns" | "circles" | "dashed" | a shape name | ... */
  readonly style?: string;
  readonly linewidth?: number;
  /** Marker placement: "abovebar" | "belowbar" | "top" | "bottom" | "absolute". */
  readonly location?: string;
  readonly text?: string;
  readonly data: readonly PinePoint[];
}

/** A `fill()` between two plotted series, colours resolved per bar. */
export interface PineFillView {
  readonly plotId1: string;
  readonly plotId2: string;
  readonly color: string;
  readonly title: string;
  readonly colors?: readonly (string | null)[];
}

/** One script drawing object; `props` is the engine's own field set. */
export interface PineDrawingView {
  readonly id: string;
  readonly kind: "line" | "label" | "box" | "table" | "polyline" | "linefill";
  /** The bar the drawing was created on (0-based). */
  readonly bar: number;
  readonly props: Readonly<Record<string, unknown>>;
}

export interface PineTradeView {
  readonly id: string;
  readonly entryId?: string;
  readonly exitId?: string;
  readonly direction: "long" | "short";
  readonly entryTimeMs: number;
  readonly entryPrice: number;
  readonly exitTimeMs: number;
  readonly exitPrice: number;
  readonly qty: number;
  readonly pnl: number;
  readonly entryBarIndex?: number;
  readonly exitBarIndex?: number;
}

export interface PineOpenPositionView {
  readonly size: number;
  readonly avgPrice: number;
  readonly entryTimeMs?: number;
  readonly entryPrice?: number;
}

export interface PineSummaryView {
  readonly netProfit: number;
  readonly closedTrades: number;
  readonly winRate: number;
  /** From the engine's performance report; absent for studies. */
  readonly profitFactor?: number;
  readonly maxDrawdown?: number;
  readonly percentProfitable?: number;
}

export interface PineEquityPoint {
  readonly timeMs: number;
  readonly equity: number;
}

/** Everything one run produced, in wire form. */
export interface PineRunResult {
  readonly protocolVersion: number;
  readonly meta: PineMetaView | undefined;
  readonly inputs: readonly PineInputView[];
  readonly series: readonly PineSeriesView[];
  readonly fills: readonly PineFillView[];
  readonly drawings: readonly PineDrawingView[];
  /** Drawings the engine produced before the cap was applied. */
  readonly drawingsTotal: number;
  readonly drawingsCapped: boolean;
  readonly trades: readonly PineTradeView[];
  readonly openPosition: PineOpenPositionView | undefined;
  readonly summary: PineSummaryView | undefined;
  readonly equity: readonly PineEquityPoint[];
  readonly errors: readonly PineErrorView[];
  readonly warnings: readonly string[];
  readonly barsProcessed: number;
  readonly elapsedMs: number;
}

/** One candle in the engine's own shape (epoch ms OHLCV, nothing else). */
export interface PineCandle {
  readonly time: number;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  readonly volume: number;
}

export interface PineRunRequest {
  readonly protocolVersion: number;
  readonly source: string;
  readonly symbol: string;
  /** Pine timeframe spelling ("60", "D", ...), already mapped. */
  readonly timeframe: string;
  readonly candles: readonly PineCandle[];
  /** Input overrides by engine input id; absent keys keep script defaults. */
  readonly inputs: Readonly<Record<string, PineInputValue>>;
  /**
   * Library sources keyed by import path ("user/name/version"). DaChart
   * has no library store yet, so the web client sends none and importing
   * scripts fail compile with the engine's own message; the seam exists
   * because the Phase 0 harness resolves libraries exactly this way.
   */
  readonly libraries?: Readonly<Record<string, string>>;
}

/** Worker request envelope. */
export type PineWorkerRequest =
  | { readonly kind: "run"; readonly id: number; readonly request: PineRunRequest }
  | { readonly kind: "debug"; readonly id: number; readonly request: PineDebugRequest };

/** Worker response envelope: a result, or a host-level failure message. */
export type PineWorkerResponse =
  | { readonly kind: "result"; readonly id: number; readonly result: PineRunResult }
  | { readonly kind: "debug-result"; readonly id: number; readonly result: PineDebugResult }
  | { readonly kind: "failure"; readonly id: number; readonly message: string };

// ---------------------------------------------------------------------------
// Pine debugger (Phase 4). The scope is the Phase 0 spike verdict's:
// RUN-TO-POINT debugging. There is no paused live execution to resume --
// every debug action re-runs the host bar loop from bar 0 to the target
// point, deterministically, and inspects there. Halting aborts the bar
// mid-execution; the values shown are "as of the last executed statement".
// Only named variables are inspectable (values live in the engine's
// per-variable Series); arbitrary expression evaluation does not exist.
// ---------------------------------------------------------------------------

/** One inspected variable at the halt point; `null` is Pine `na`. */
export interface PineDebugVariableView {
  readonly name: string;
  readonly value: number | string | boolean | null;
}

/** Where a debug run stopped, and what the world looked like there. */
export interface PineDebugHaltView {
  /** 0-based bar the run halted on. */
  readonly bar: number;
  /**
   * 1-based Pine line of the breakpoint hit, or null for an end-of-bar
   * halt (run-to-bar / step), where no single line is "current".
   */
  readonly line: number | null;
  /** True when the halt aborted the bar mid-execution (a breakpoint hit). */
  readonly midBar: boolean;
  /** Named variables in declaration order, values at the halt point. */
  readonly variables: readonly PineDebugVariableView[];
  /** The halted bar itself (bar context for the inspection panel). */
  readonly candle: PineCandle;
  /**
   * Breakpoint hits counted on the halt bar up to and including this
   * halt (for an end-of-bar halt: all hits counted on that bar).
   * "Continue" is a fresh run with `fromBar` = this bar and
   * `skipHits` = this number: the next hit after the halt point.
   */
  readonly hitsOnBar: number;
}

/** Everything one debug run produced, in wire form. */
export interface PineDebugResult {
  readonly protocolVersion: number;
  readonly meta: PineMetaView | undefined;
  readonly inputs: readonly PineInputView[];
  readonly errors: readonly PineErrorView[];
  readonly warnings: readonly string[];
  /** The halt, or null when the run reached its end without halting. */
  readonly halt: PineDebugHaltView | null;
  /** Last bar fully executed (-1 when none). */
  readonly completedBar: number;
  readonly elapsedMs: number;
}

/** One debug action: a fresh run-to-point over the same request shape. */
export interface PineDebugRequest {
  /** The run to debug (same shape as a normal run, inputs included). */
  readonly run: PineRunRequest;
  /**
   * "bar": run to the point (targetBar, first breakpoint hit inside
   * that bar -- or its end when no breakpoint fires there);
   * breakpoints are armed on the target bar only, earlier bars are
   * just the runway. "breakpoint": run until the next breakpoint hit
   * after the continue cursor (`fromBar` / `skipHits`), or to the
   * last bar.
   */
  readonly mode: "bar" | "breakpoint";
  /** 0-based target bar for mode "bar"; ignored otherwise. */
  readonly targetBar?: number;
  /** 1-based Pine lines carrying breakpoints. */
  readonly breakpoints: readonly number[];
  /**
   * Continue cursor, first half: hits on bars before `fromBar` are
   * ignored entirely. Defaults to bar 0 (count from the start).
   */
  readonly fromBar?: number;
  /**
   * Continue cursor, second half: breakpoint hits to pass over on
   * bars from `fromBar` onward before halting. With `fromBar` set to
   * a halt's bar and `skipHits` to its `hitsOnBar`, the run halts at
   * the first hit after that halt.
   */
  readonly skipHits?: number;
}
