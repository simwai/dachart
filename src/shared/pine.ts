// The projection carries values, not engine objects -- a point is a
// number, an OHLC tuple, a colour, or null (Pine `na`) -- so the whole
// result survives structured clone unchanged.
import { z } from "zod"

export const PINE_PROTOCOL_VERSION = 1

export const MAX_SCRIPT_DRAWINGS = 500

/**
 * Log lines a run result carries. The engine retains a script's last
 * 10,000 messages; the wire and the console keep the most recent 1,000,
 * which is past what anyone reads in an editor panel, and the result
 * states the true total beside the cap.
 */
export const MAX_PINE_LOG_ENTRIES = 1000

export function toPineTimeframe(timeframe: string): string | undefined {
  switch (timeframe) {
    case "1m":
      return "1"
    case "3m":
      return "3"
    case "5m":
      return "5"
    case "15m":
      return "15"
    case "30m":
      return "30"
    case "1h":
      return "60"
    case "2h":
      return "120"
    case "3h":
      return "180"
    case "4h":
      return "240"
    case "6h":
      return "360"
    case "12h":
      return "720"
    case "1d":
      return "D"
    case "1w":
      return "W"
    case "1M":
      return "M"
    default:
      return undefined
  }
}

export type PineInputValue = number | string | boolean

export interface PineInputView {
  readonly id: string
  readonly title: string
  /** Engine type: "integer" | "float" | "bool" | "string" | "source" | ... */
  readonly type: string
  readonly defaultValue: PineInputValue
  readonly currentValue: PineInputValue
  readonly minval?: number
  readonly maxval?: number
  readonly step?: number
  readonly options?: readonly PineInputValue[]
  readonly tooltip?: string
  readonly group?: string
}

/**
 * One overridable `strategy()` declaration argument, projected from
 * the engine's property view: `current` is the value the run
 * actually used (host override folded in), `declared` the script's
 * own, which is what a reset returns to.
 */
export interface PinePropertyView {
  readonly key: string
  readonly title: string
  /** Engine type: "float" | "integer" | "string". */
  readonly type: string
  readonly current: PineInputValue
  readonly declared: PineInputValue
  readonly options?: string[]
  readonly unit?: string
  readonly minval?: number
  readonly group?: string
}

export const pinePropertyViewSchema = z.object({
  key: z.string(),
  title: z.string(),
  type: z.string(),
  current: z.union([z.number(), z.string(), z.boolean()]),
  declared: z.union([z.number(), z.string(), z.boolean()]),
  options: z.array(z.string()).optional(),
  unit: z.string().optional(),
  minval: z.number().optional(),
  group: z.string().optional(),
})

/** An engine error anchored to a Pine source position (1-based line). */
export interface PineErrorView {
  readonly phase: "parse" | "transpile" | "runtime"
  readonly line?: number
  /** 0-based column, as the engine reports it. */
  readonly col?: number
  readonly message: string
  readonly severity: "error" | "warning"
  /** 0-based bar a runtime error was raised on, when known. */
  readonly bar?: number
}

/** One `log.info` / `log.warning` / `log.error` line a script emitted. */
export interface PineLogView {
  readonly level: "info" | "warning" | "error"
  readonly message: string
  /** 0-based bar the line was emitted on. */
  readonly bar: number
  /** The bar's open time, epoch ms. */
  readonly timeMs: number
}

export interface PineMetaView {
  readonly kind: "study" | "indicator" | "strategy" | "library"
  readonly title: string
  readonly overlay: boolean
}

export type PinePoint =
  | { readonly value: number; readonly color?: string }
  | {
      readonly open: number
      readonly high: number
      readonly low: number
      readonly close: number
      readonly color?: string
    }
  | { readonly color: string }
  | null

export interface PineSeriesView {
  readonly id: string
  readonly title: string
  readonly type: "line" | "candle" | "marker" | "arrow" | "bgcolor" | "barcolor"
  readonly pane: "main" | "sub"
  readonly color?: string
  /** The script's plot style: "line" | "columns" | "circles" | "dashed" | a shape name | ... */
  readonly style?: string
  readonly linewidth?: number
  /** Marker placement: "abovebar" | "belowbar" | "top" | "bottom" | "absolute". */
  readonly location?: string
  readonly text?: string
  /** Marker text size name, when the script set one: "tiny" | "small" | "normal" | "large" | "huge". */
  readonly size?: string
  /** Marker text colour, when the engine resolved one for the script. */
  readonly textColor?: string
  readonly data: readonly PinePoint[]
}

export interface PineFillView {
  readonly plotId1: string
  readonly plotId2: string
  readonly color: string
  readonly title: string
  readonly colors?: readonly (string | null)[]
}

/** `props` is the engine's own field set, passed through as-is. */
export interface PineDrawingView {
  readonly id: string
  readonly kind: "line" | "label" | "box" | "table" | "polyline" | "linefill"
  /** The bar the drawing was created on (0-based). */
  readonly bar: number
  readonly props: Readonly<Record<string, unknown>>
}

export interface PineTableCellView {
  readonly column: number
  readonly row: number
  readonly text: string
  readonly textColor?: string
  readonly backgroundColor?: string
  /** Engine size name: "tiny" | "small" | "normal" | "large" | "huge". */
  readonly textSize?: string
  /** Engine alignment name: "left" | "center" | "right". */
  readonly textHAlign?: string
  /** Engine alignment name: "top" | "center" | "bottom". */
  readonly textVAlign?: string
  readonly tooltip?: string
  /** Merge extent: this cell spans through (mergedEndColumn, mergedEndRow). */
  readonly mergedEndColumn?: number
  readonly mergedEndRow?: number
}

export const pineTableCellViewSchema = z.object({
  column: z.number().int().nonnegative(),
  row: z.number().int().nonnegative(),
  text: z.string(),
  textColor: z.string().optional(),
  backgroundColor: z.string().optional(),
  textSize: z.string().optional(),
  textHAlign: z.string().optional(),
  textVAlign: z.string().optional(),
  tooltip: z.string().optional(),
  mergedEndColumn: z.number().int().nonnegative().optional(),
  mergedEndRow: z.number().int().nonnegative().optional(),
})

/**
 * A script table's final state: the grid as of the run's last bar,
 * which is what any chart surface can show -- historical table states
 * are not part of the result.
 */
export interface PineTableView {
  readonly id: string
  /**
   * The engine's position name ("top_right", ...). The bottom panel's
   * tables tab is the table's location in this app, so the position a
   * script asked for is carried as information, not honoured as layout.
   */
  readonly position: string
  readonly columns: number
  readonly rows: number
  readonly backgroundColor?: string
  readonly borderColor?: string
  readonly borderWidth?: number
  readonly frameColor?: string
  readonly frameWidth?: number
  /**
   * The table's own text defaults from `table.new`, carried because a
   * cell written only through `table.cell_set_*` calls holds no colour
   * or size of its own -- the renderer resolves those cells through
   * these, the way TradingView cascades them.
   */
  readonly textColor?: string
  /** Engine size name: "tiny" | "small" | "normal" | "large" | "huge". */
  readonly textSize?: string
  /** Written cells only; a grid position without an entry is empty. */
  readonly cells: readonly PineTableCellView[]
}

export const pineTableViewSchema = z.object({
  id: z.string(),
  position: z.string(),
  columns: z.number().int().nonnegative(),
  rows: z.number().int().nonnegative(),
  backgroundColor: z.string().optional(),
  borderColor: z.string().optional(),
  borderWidth: z.number().optional(),
  frameColor: z.string().optional(),
  frameWidth: z.number().optional(),
  textColor: z.string().optional(),
  textSize: z.string().optional(),
  cells: z.array(pineTableCellViewSchema),
})

export interface PineTradeView {
  readonly id: string
  readonly entryId?: string
  readonly exitId?: string
  readonly direction: "long" | "short"
  readonly entryTimeMs: number
  readonly entryPrice: number
  readonly exitTimeMs: number
  readonly exitPrice: number
  readonly qty: number
  readonly pnl: number
  readonly entryBarIndex?: number
  readonly exitBarIndex?: number
}

export interface PineOpenPositionView {
  readonly size: number
  readonly avgPrice: number
  readonly entryTimeMs?: number
  readonly entryPrice?: number
}

export interface PineSummaryView {
  readonly netProfit: number
  readonly closedTrades: number
  readonly winRate: number
  /** From the engine's performance report; absent for studies. */
  readonly profitFactor?: number
  readonly maxDrawdown?: number
  readonly percentProfitable?: number
}

export interface PineEquityPoint {
  readonly timeMs: number
  readonly equity: number
}

export interface PineRunResult {
  readonly protocolVersion: number
  readonly meta: PineMetaView | undefined
  readonly inputs: readonly PineInputView[]
  /** The strategy properties the run used; empty for studies. */
  readonly properties: readonly PinePropertyView[]
  readonly series: readonly PineSeriesView[]
  readonly fills: readonly PineFillView[]
  readonly drawings: readonly PineDrawingView[]
  /** Drawings the engine produced before the cap was applied. */
  readonly drawingsTotal: number
  readonly drawingsCapped: boolean
  /** Final state of every table the script created and did not delete. */
  readonly tables: readonly PineTableView[]
  readonly trades: readonly PineTradeView[]
  readonly openPosition: PineOpenPositionView | undefined
  readonly summary: PineSummaryView | undefined
  readonly equity: readonly PineEquityPoint[]
  readonly errors: readonly PineErrorView[]
  readonly warnings: readonly string[]
  /** The script's `log.*` output, most recent entries up to the cap. */
  readonly logs: readonly PineLogView[]
  /** Log lines the run produced before the cap was applied. */
  readonly logsTotal: number
  readonly logsCapped: boolean
  readonly barsProcessed: number
  readonly elapsedMs: number
}

/** One candle in the engine's own shape (epoch ms OHLCV, nothing else). */
export interface PineCandle {
  readonly time: number
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
  readonly volume: number
}

// The wire schemas below mirror the run-result views above field for
// field. They exist for the one place a run result crosses a trust
// boundary as data: a published share snapshot, where the payload is
// validated on the way in and parsed back on the way out, and where a
// source field must be impossible to smuggle through.
export const pineCandleSchema = z.object({
  time: z.number(),
  open: z.number(),
  high: z.number(),
  low: z.number(),
  close: z.number(),
  volume: z.number(),
})

export const pineMetaViewSchema = z.object({
  kind: z.enum(["study", "indicator", "strategy", "library"]),
  title: z.string(),
  overlay: z.boolean(),
})

export const pinePointSchema = z.union([
  z.object({ value: z.number(), color: z.string().optional() }),
  z.object({
    open: z.number(),
    high: z.number(),
    low: z.number(),
    close: z.number(),
    color: z.string().optional(),
  }),
  z.object({ color: z.string() }),
  z.null(),
])

export const pineSeriesViewSchema = z.object({
  id: z.string(),
  title: z.string(),
  type: z.enum(["line", "candle", "marker", "arrow", "bgcolor", "barcolor"]),
  pane: z.enum(["main", "sub"]),
  color: z.string().optional(),
  style: z.string().optional(),
  linewidth: z.number().optional(),
  location: z.string().optional(),
  text: z.string().optional(),
  size: z.string().optional(),
  textColor: z.string().optional(),
  data: z.array(pinePointSchema).max(20_000),
})

export const pineFillViewSchema = z.object({
  plotId1: z.string(),
  plotId2: z.string(),
  color: z.string(),
  title: z.string(),
  colors: z.array(z.string().nullable()).optional(),
})

export const pineDrawingViewSchema = z.object({
  id: z.string(),
  kind: z.enum(["line", "label", "box", "table", "polyline", "linefill"]),
  bar: z.number(),
  props: z.record(z.string(), z.unknown()),
})

export const pineTradeViewSchema = z.object({
  id: z.string(),
  entryId: z.string().optional(),
  exitId: z.string().optional(),
  direction: z.enum(["long", "short"]),
  entryTimeMs: z.number(),
  entryPrice: z.number(),
  exitTimeMs: z.number(),
  exitPrice: z.number(),
  qty: z.number(),
  pnl: z.number(),
  entryBarIndex: z.number().optional(),
  exitBarIndex: z.number().optional(),
})

export const pineOpenPositionViewSchema = z.object({
  size: z.number(),
  avgPrice: z.number(),
  entryTimeMs: z.number().optional(),
  entryPrice: z.number().optional(),
})

/** One security series the host fetched for a run, keyed exactly as the script asked for it. */
export interface PineHostSecurity {
  /** The symbol spelling the script requested ("NASDAQ:AAPL"), not the app's symbol id. */
  readonly symbol: string
  /** The Pine timeframe spelling the script requested ("D", "240"). */
  readonly timeframe: string
  readonly candles: readonly PineCandle[]
}

/** Samples for one `request.currency_rate(from, to)` pair: day-start ms + rate. */
export interface PineHostCurrencyRate {
  readonly from: string
  readonly to: string
  readonly samples: readonly { readonly time: number; readonly value: number }[]
}

/**
 * Data a host fetched on a script's behalf. The engine can only
 * answer `request.*` calls from what the host supplies; a run
 * without host data computes those calls as `na` (securities) or
 * fails (the request-data family — see pine-host-data.ts).
 */
export interface PineHostData {
  readonly securities?: readonly PineHostSecurity[]
  readonly currencyRates?: readonly PineHostCurrencyRate[]
}

export interface PineRunRequest {
  readonly protocolVersion: number
  readonly source: string
  readonly symbol: string
  /** Pine timeframe spelling ("60", "D", ...), already mapped. */
  readonly timeframe: string
  readonly candles: readonly PineCandle[]
  /**
   * Host-supplied data for the script's `request.*` calls, fetched by
   * a two-pass host after a first run reported what was missing.
   * Absent on first passes and on hosts that cannot fetch.
   */
  readonly hostData?: PineHostData
  /** Input overrides by engine input id; absent keys keep script defaults. */
  readonly inputs: Readonly<Record<string, PineInputValue>>
  /**
   * Strategy property overrides by engine property key; absent keys
   * keep the script's declared values (the same contract as inputs).
   */
  readonly properties?: Readonly<Record<string, PineInputValue>>
  /**
   * Library sources keyed by import path ("user/name/version"). There is
   * no library store yet, so the web client sends none and scripts that
   * import libraries fail compile with the engine's own message.
   */
  readonly libraries?: Readonly<Record<string, string>>
  /**
   * Lean projection for batch consumers (walk-forward): the result
   * carries trades, equity, summary, inputs, properties and errors
   * only — no series, fills, drawings, tables or logs cross the wire.
   * The engine computes identically; only the projection shrinks.
   */
  readonly lean?: boolean
}

export type PineWorkerRequest =
  | { readonly kind: "run"; readonly id: number; readonly request: PineRunRequest }
  | { readonly kind: "debug"; readonly id: number; readonly request: PineDebugRequest }

export type PineWorkerResponse =
  | { readonly kind: "result"; readonly id: number; readonly result: PineRunResult }
  | { readonly kind: "debug-result"; readonly id: number; readonly result: PineDebugResult }
  | { readonly kind: "failure"; readonly id: number; readonly message: string }

/** One inspected variable at the halt point; `null` is Pine `na`. */
export interface PineDebugVariableView {
  readonly name: string
  readonly value: number | string | boolean | null
}

export interface PineDebugHaltView {
  /** 0-based bar the run halted on. */
  readonly bar: number
  /**
   * 1-based Pine line of the breakpoint hit, or null for an end-of-bar
   * halt (run-to-bar / step), where no single line is "current".
   */
  readonly line: number | null
  /** True when the halt aborted the bar mid-execution (a breakpoint hit). */
  readonly midBar: boolean
  /** Named variables in declaration order, values at the halt point. */
  readonly variables: readonly PineDebugVariableView[]
  readonly candle: PineCandle
  /**
   * Breakpoint hits counted on the halt bar up to and including this
   * halt (for an end-of-bar halt: all hits counted on that bar).
   * "Continue" is a fresh run with `fromBar` = this bar and
   * `skipHits` = this number: the next hit after the halt point.
   */
  readonly hitsOnBar: number
}

export interface PineDebugResult {
  readonly protocolVersion: number
  readonly meta: PineMetaView | undefined
  readonly inputs: readonly PineInputView[]
  /** The strategy properties the debug run used; empty for studies. */
  readonly properties: readonly PinePropertyView[]
  readonly errors: readonly PineErrorView[]
  readonly warnings: readonly string[]
  /** The halt, or null when the run reached its end without halting. */
  readonly halt: PineDebugHaltView | null
  /** Last bar fully executed (-1 when none). */
  readonly completedBar: number
  readonly elapsedMs: number
}

/** One debug action: a fresh run-to-point over the same request shape. */
export interface PineDebugRequest {
  readonly run: PineRunRequest
  /**
   * "bar": run to the point (targetBar, first breakpoint hit inside
   * that bar -- or its end when no breakpoint fires there);
   * breakpoints are armed on the target bar only, earlier bars are
   * just the runway. "breakpoint": run until the next breakpoint hit
   * after the continue cursor (`fromBar` / `skipHits`), or to the
   * last bar.
   */
  readonly mode: "bar" | "breakpoint"
  /** 0-based target bar for mode "bar"; ignored otherwise. */
  readonly targetBar?: number
  /** 1-based Pine lines carrying breakpoints. */
  readonly breakpoints: readonly number[]
  /**
   * Continue cursor, first half: hits on bars before `fromBar` are
   * ignored entirely. Defaults to bar 0 (count from the start).
   */
  readonly fromBar?: number
  /**
   * Continue cursor, second half: breakpoint hits to pass over on
   * bars from `fromBar` onward before halting. With `fromBar` set to
   * a halt's bar and `skipHits` to its `hitsOnBar`, the run halts at
   * the first hit after that halt.
   */
  readonly skipHits?: number
}
