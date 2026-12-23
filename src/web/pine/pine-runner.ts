// The Pine engine seam: one script run, in pure form.
// This module is the ONLY place the web app touches OpenPineScript. The
// Web Worker calls it per run; the corpus acceptance test imports it in
// Node and compares its output against the Phase 0 harness path. It has
// no DOM, Vue or worker dependencies on purpose.
//
// Semantics follow the Phase 0 harness (engine-test/run_one.mjs): a fresh
// Session per run, `setChart` before compile, libraries supplied by the
// caller, compile errors reported without running, run errors reported
// alongside whatever the run produced.

import { Session } from "openpinescript";
import type {
  Compiled,
  Drawing,
  EngineError,
  InputView,
  RenderSeries,
  SimResult,
} from "openpinescript";

/** One render point; the package root does not re-export this type. */
type RenderPoint = RenderSeries["data"][number];

import {
  MAX_SCRIPT_DRAWINGS,
  PINE_PROTOCOL_VERSION,
  type PineDrawingView,
  type PineErrorView,
  type PineFillView,
  type PineInputValue,
  type PineInputView,
  type PinePoint,
  type PineRunRequest,
  type PineRunResult,
  type PineSeriesView,
  type PineTradeView,
} from "../../shared/pine.js";

/** The engine types `SimResult.trades` as any[]; this is its real shape. */
interface EngineTradeLike {
  readonly id?: unknown;
  readonly entryId?: unknown;
  readonly exitId?: unknown;
  readonly direction?: unknown;
  readonly entryTime?: unknown;
  readonly entryPrice?: unknown;
  readonly exitTime?: unknown;
  readonly exitPrice?: unknown;
  readonly qty?: unknown;
  readonly pnl?: unknown;
  readonly entryBarIndex?: unknown;
  readonly exitBarIndex?: unknown;
}

function toInputValue(value: unknown): PineInputValue {
  if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") {
    return value;
  }
  return "";
}

/** Shared with the debugger module (Phase 4), which projects the same views. */
export function toInputView(input: InputView): PineInputView {
  const options = (input.options ?? []).map(toInputValue).filter((value) => value !== "");
  return {
    id: input.id,
    title: input.title,
    type: input.type,
    defaultValue: toInputValue(input.default),
    currentValue: toInputValue(input.current),
    ...(input.minval !== undefined ? { minval: input.minval } : {}),
    ...(input.maxval !== undefined ? { maxval: input.maxval } : {}),
    ...(input.step !== undefined ? { step: input.step } : {}),
    ...(options.length > 0 ? { options } : {}),
    ...(input.tooltip !== undefined ? { tooltip: input.tooltip } : {}),
    ...(input.group !== undefined ? { group: input.group } : {}),
  };
}

/** Shared with the debugger module (Phase 4), which projects the same views. */
export function toErrorView(error: EngineError): PineErrorView {
  return {
    phase: error.phase,
    message: error.message,
    severity: error.severity,
    ...(error.line !== undefined ? { line: error.line } : {}),
    ...(error.col !== undefined ? { col: error.col } : {}),
    ...(error.bar !== undefined ? { bar: error.bar } : {}),
  };
}

/** Shared with the debugger module (Phase 4), which projects the same views. */
export function exceptionError(phase: PineErrorView["phase"], error: unknown): PineErrorView {
  return {
    phase,
    message: error instanceof Error ? error.message : "The Pine engine failed unexpectedly.",
    severity: "error",
  };
}

/** A non-finite value is Pine `na`; the wire form spells it as null. */
function toPoint(point: RenderPoint): PinePoint {
  if (point === null) {
    return null;
  }
  if ("value" in point) {
    if (!Number.isFinite(point.value)) {
      return null;
    }
    return point.color !== undefined
      ? { value: point.value, color: point.color }
      : { value: point.value };
  }
  if ("open" in point) {
    if (
      !Number.isFinite(point.open) ||
      !Number.isFinite(point.high) ||
      !Number.isFinite(point.low) ||
      !Number.isFinite(point.close)
    ) {
      return null;
    }
    return point.color !== undefined
      ? {
          open: point.open,
          high: point.high,
          low: point.low,
          close: point.close,
          color: point.color,
        }
      : { open: point.open, high: point.high, low: point.low, close: point.close };
  }
  return { color: point.color };
}

function toSeriesView(series: RenderSeries): PineSeriesView {
  return {
    id: series.id,
    title: series.title,
    type: series.type,
    pane: series.pane,
    ...(series.color !== undefined ? { color: series.color } : {}),
    ...(series.style !== undefined ? { style: String(series.style) } : {}),
    ...(series.linewidth !== undefined ? { linewidth: series.linewidth } : {}),
    ...(series.location !== undefined ? { location: series.location } : {}),
    ...(series.text !== undefined ? { text: series.text } : {}),
    data: series.data.map(toPoint),
  };
}

function toDrawingView(drawing: Drawing): PineDrawingView {
  return {
    id: drawing.id,
    kind: drawing.kind,
    bar: drawing.bar,
    props: drawing.props,
  };
}

function toTradeView(trade: EngineTradeLike): PineTradeView | undefined {
  if (
    typeof trade.entryTime !== "number" ||
    typeof trade.entryPrice !== "number" ||
    typeof trade.exitTime !== "number" ||
    typeof trade.exitPrice !== "number" ||
    typeof trade.qty !== "number" ||
    typeof trade.pnl !== "number" ||
    (trade.direction !== "long" && trade.direction !== "short")
  ) {
    return undefined;
  }
  return {
    id: typeof trade.id === "string" ? trade.id : "",
    direction: trade.direction,
    entryTimeMs: trade.entryTime,
    entryPrice: trade.entryPrice,
    exitTimeMs: trade.exitTime,
    exitPrice: trade.exitPrice,
    qty: trade.qty,
    pnl: trade.pnl,
    ...(typeof trade.entryId === "string" ? { entryId: trade.entryId } : {}),
    ...(typeof trade.exitId === "string" ? { exitId: trade.exitId } : {}),
    ...(typeof trade.entryBarIndex === "number" ? { entryBarIndex: trade.entryBarIndex } : {}),
    ...(typeof trade.exitBarIndex === "number" ? { exitBarIndex: trade.exitBarIndex } : {}),
  };
}

function emptyResult(compiled: Compiled, startedAt: number): PineRunResult {
  return {
    protocolVersion: PINE_PROTOCOL_VERSION,
    meta: compiled.meta
      ? { kind: compiled.meta.kind, title: compiled.meta.title, overlay: compiled.meta.overlay }
      : undefined,
    inputs: compiled.inputs.map(toInputView),
    series: [],
    fills: [],
    drawings: [],
    drawingsTotal: 0,
    drawingsCapped: false,
    trades: [],
    openPosition: undefined,
    summary: undefined,
    equity: [],
    errors: compiled.errors.map(toErrorView),
    warnings: [],
    barsProcessed: 0,
    elapsedMs: Date.now() - startedAt,
  };
}

function projectResult(compiled: Compiled, result: SimResult, startedAt: number): PineRunResult {
  const trades: PineTradeView[] = [];
  for (const raw of result.trades as EngineTradeLike[]) {
    const view = toTradeView(raw);
    if (view) {
      trades.push(view);
    }
  }
  const fills: PineFillView[] = result.fills.map((fill) => ({
    plotId1: fill.plotId1,
    plotId2: fill.plotId2,
    color: fill.color,
    title: fill.title,
    ...(fill.colors !== undefined ? { colors: fill.colors } : {}),
  }));
  const position = result.position;
  return {
    protocolVersion: PINE_PROTOCOL_VERSION,
    meta: compiled.meta
      ? { kind: compiled.meta.kind, title: compiled.meta.title, overlay: compiled.meta.overlay }
      : undefined,
    inputs: compiled.inputs.map(toInputView),
    series: result.series.map(toSeriesView),
    fills,
    drawings: result.drawings.slice(0, MAX_SCRIPT_DRAWINGS).map(toDrawingView),
    drawingsTotal: result.drawings.length,
    drawingsCapped: result.drawings.length > MAX_SCRIPT_DRAWINGS,
    trades,
    openPosition:
      position && position.size !== 0
        ? {
            size: position.size,
            avgPrice: position.avgPrice,
            ...(position.entryTime !== undefined ? { entryTimeMs: position.entryTime } : {}),
            ...(position.entries?.[0] ? { entryPrice: position.entries[0].price } : {}),
          }
        : undefined,
    summary: result.summary
      ? {
          netProfit: result.summary.netProfit,
          closedTrades: result.summary.closedTrades,
          winRate: result.summary.winRate,
          ...(result.performance
            ? {
                profitFactor: result.performance.all.profitFactor,
                maxDrawdown: result.performance.all.maxDrawdown,
                percentProfitable: result.performance.all.percentProfitable,
              }
            : {}),
        }
      : undefined,
    equity: result.equity.map((point) => ({ timeMs: point.time, equity: point.equity })),
    errors: result.errors.map(toErrorView),
    warnings: result.warnings,
    barsProcessed: result.barsProcessed,
    elapsedMs: Date.now() - startedAt,
  };
}

/**
 * Run one script over the given candles. Never throws for script-level
 * problems: compile and runtime failures come back as error views, the
 * way the Phase 0 harness classified them.
 */
export function runPineScript(request: PineRunRequest): PineRunResult {
  const startedAt = Date.now();
  const session = new Session();
  session.setChart({ symbol: request.symbol, timeframe: request.timeframe });

  let compiled: Compiled;
  try {
    compiled = session.compile(request.source, {
      libraries: request.libraries ?? {},
    });
  } catch (error) {
    return {
      protocolVersion: PINE_PROTOCOL_VERSION,
      meta: undefined,
      inputs: [],
      series: [],
      fills: [],
      drawings: [],
      drawingsTotal: 0,
      drawingsCapped: false,
      trades: [],
      openPosition: undefined,
      summary: undefined,
      equity: [],
      errors: [exceptionError("parse", error)],
      warnings: [],
      barsProcessed: 0,
      elapsedMs: Date.now() - startedAt,
    };
  }

  if (compiled.errors.some((error) => error.severity === "error")) {
    return emptyResult(compiled, startedAt);
  }

  // Overrides apply by engine input id; unknown ids are dropped rather
  // than handed to the engine.
  const knownIds = new Set(compiled.inputs.map((input) => input.id));
  const overrides: Record<string, PineInputValue> = {};
  for (const [id, value] of Object.entries(request.inputs)) {
    if (knownIds.has(id)) {
      overrides[id] = value;
    }
  }
  if (Object.keys(overrides).length > 0) {
    session.setInputs(overrides);
  }

  try {
    const result = session.runHistory(
      request.candles.map((candle) => ({
        time: candle.time,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
        volume: candle.volume,
      })),
    );
    return projectResult(compiled, result, startedAt);
  } catch (error) {
    const base = emptyResult(compiled, startedAt);
    return { ...base, errors: [...base.errors, exceptionError("runtime", error)] };
  }
}
