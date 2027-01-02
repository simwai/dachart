// The only place the app touches OpenPineScript, and free of DOM,
// Vue and worker dependencies on purpose: the browser worker, the
// corpus acceptance tests and the server-side paper service all
// project runs through this one module, so a trade means the same
// thing on every surface.
import { Session } from 'openpinescript'
import type {
  ChartSettings,
  Compiled,
  Drawing,
  EngineError,
  InputView,
  LogEntry,
  PropertyView,
  RenderSeries,
  SimResult,
} from 'openpinescript'
import { from } from 'super-result'
import { z } from 'zod'

/** One render point; the package root does not re-export this type. */
type RenderPoint = RenderSeries['data'][number]

import { MAX_PINE_LOG_ENTRIES, MAX_SCRIPT_DRAWINGS, PINE_PROTOCOL_VERSION } from './pine.js'
import { type PineInputValue } from './pine-input-value.type.js'
import { type PinePoint } from './pine-point.type.js'
import { type PineDrawingView } from './pine-drawing-view.interface.js'
import { type PineErrorView } from './pine-error-view.interface.js'
import { type PineFillView } from './pine-fill-view.interface.js'
import { type PineInputView } from './pine-input-view.interface.js'
import { type PineLogView } from './pine-log-view.interface.js'
import { type PreparedPineRun } from './pine-prepared-run.type.js'
import { type PinePropertyView } from './pine-property-view.interface.js'
import { type PineRunRequest } from './pine-run-request.interface.js'
import { type PineRunResult } from './pine-run-result.interface.js'
import { type PineSeriesView } from './pine-series-view.interface.js'
import { dollarStableAnchor, mergedPineSymbolInfo } from './derive-pine-symbol-info.js'
import { type PineTableCellView } from './pine-table-cell-view.interface.js'
import { type PineTableView } from './pine-table-view.interface.js'
import { type PineTradeView } from './pine-trade-view.interface.js'
import {
  maxBarsBackError,
  maxBarsBackViolation,
  withRequestDataLimitations,
} from './pine-host-data.js'
import {
  effectivePropertyViews,
  filterPropertyOverrides,
  type TesterProperties,
} from './tester-properties.js'

/** The engine types `SimResult.trades` as any[]; this is its real shape. */
interface EngineTradeLike {
  readonly id?: unknown
  readonly entryId?: unknown
  readonly exitId?: unknown
  readonly direction?: unknown
  readonly entryTime?: unknown
  readonly entryPrice?: unknown
  readonly exitTime?: unknown
  readonly exitPrice?: unknown
  readonly qty?: unknown
  readonly pnl?: unknown
  readonly entryBarIndex?: unknown
  readonly exitBarIndex?: unknown
}

const inputValueSchema = z.union([z.number(), z.string(), z.boolean()])

function toInputValue(value: unknown): PineInputValue {
  const parsed = inputValueSchema.safeParse(value)
  return parsed.success ? parsed.data : ''
}

export function toInputView(input: InputView): PineInputView {
  const options = (input.options ?? []).map(toInputValue).filter((value) => value !== '')
  const rawDefault = toInputValue(input.default)
  const rawCurrent = toInputValue(input.current)
  // The engine mistypes an untyped v4 input() whose defval is a
  // boolean: it reports type "float" with a true/false default, so
  // the settings sheet rendered a 0/1 number field for a switch.
  // The value's own type is the ground truth for the bool kind, and
  // a bool view always carries real booleans (never 0/1).
  const type =
    input.type === 'bool' || typeof rawDefault === 'boolean' || typeof rawCurrent === 'boolean'
      ? 'bool'
      : input.type
  const asBool = (value: PineInputValue): PineInputValue =>
    typeof value === 'number' ? value !== 0 : value
  return {
    id: input.id,
    title: input.title,
    type,
    defaultValue: type === 'bool' ? asBool(rawDefault) : rawDefault,
    currentValue: type === 'bool' ? asBool(rawCurrent) : rawCurrent,
    ...(input.minval !== undefined ? { minval: input.minval } : {}),
    ...(input.maxval !== undefined ? { maxval: input.maxval } : {}),
    ...(input.step !== undefined ? { step: input.step } : {}),
    ...(options.length > 0 ? { options } : {}),
    ...(input.tooltip !== undefined ? { tooltip: input.tooltip } : {}),
    ...(input.group !== undefined ? { group: input.group } : {}),
    ...(input.inline !== undefined ? { inline: input.inline } : {}),
    ...(input.confirm !== undefined ? { confirm: input.confirm } : {}),
  }
}

export function toPropertyView(view: PropertyView): PinePropertyView {
  return {
    key: view.key,
    title: view.title,
    type: view.type,
    current: toInputValue(view.current),
    declared: toInputValue(view.declared),
    ...(view.options !== undefined ? { options: [...view.options] } : {}),
    ...(view.unit !== undefined ? { unit: view.unit } : {}),
    ...(view.minval !== undefined ? { minval: view.minval } : {}),
    ...(view.group !== undefined ? { group: view.group } : {}),
  }
}

/**
 * The overrides a run applies and the property rows it reports: the
 * request's overrides filtered to the keys this script exposes and
 * the values the schema accepts, folded into the compiled views so
 * the result states the values the run actually used (the compiled
 * views alone predate the overrides).
 */
export function appliedProperties(
  compiled: Compiled,
  requested: Readonly<Record<string, PineInputValue>> | undefined,
): { applied: TesterProperties; views: readonly PinePropertyView[] } {
  const base = compiled.properties.map(toPropertyView)
  const applied = filterPropertyOverrides(requested, base)
  return { applied, views: effectivePropertyViews(base, applied) }
}

export function toErrorView(error: EngineError): PineErrorView {
  return {
    phase: error.phase,
    message: error.message,
    severity: error.severity,
    ...(error.line !== undefined ? { line: error.line } : {}),
    ...(error.col !== undefined ? { col: error.col } : {}),
    ...(error.bar !== undefined ? { bar: error.bar } : {}),
  }
}

export function toLogView(entry: LogEntry): PineLogView {
  return { level: entry.level, message: entry.message, bar: entry.bar, timeMs: entry.time }
}

export function exceptionError(phase: PineErrorView['phase'], error: unknown): PineErrorView {
  return {
    phase,
    message: error instanceof Error ? error.message : 'The Pine engine failed unexpectedly.',
    severity: 'error',
  }
}

function toPoint(point: RenderPoint): PinePoint {
  if (point === null) {
    return null
  }
  if ('value' in point) {
    if (!Number.isFinite(point.value)) {
      return null
    }
    return point.color !== undefined
      ? { value: point.value, color: point.color }
      : { value: point.value }
  }
  if ('open' in point) {
    if (
      !Number.isFinite(point.open) ||
      !Number.isFinite(point.high) ||
      !Number.isFinite(point.low) ||
      !Number.isFinite(point.close)
    ) {
      return null
    }
    return point.color !== undefined
      ? {
          open: point.open,
          high: point.high,
          low: point.low,
          close: point.close,
          color: point.color,
        }
      : { open: point.open, high: point.high, low: point.low, close: point.close }
  }
  return { color: point.color }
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
    ...(series.size !== undefined ? { size: series.size } : {}),
    ...(series.textcolor !== undefined ? { textColor: series.textcolor } : {}),
    data: series.data.map(toPoint),
  }
}

function toDrawingView(drawing: Drawing): PineDrawingView {
  if (drawing.kind === 'table') {
    // A table's cells travel in the run's `tables`, projected into
    // plain values; the drawing entry keeps the table's own fields
    // only, because the engine's cell map is an engine object, not a
    // wire value.
    const props: Record<string, unknown> = { ...drawing.props }
    delete props['cells']
    return { id: drawing.id, kind: drawing.kind, bar: drawing.bar, props }
  }
  return {
    id: drawing.id,
    kind: drawing.kind,
    bar: drawing.bar,
    props: drawing.props,
  }
}

// A cell written only through `table.cell_set_*` calls carries just
// the fields those calls set, so every field degrades on its own
// (catch) instead of sinking the cell; the grid position is the core.
const engineTableCellSchema = z.object({
  text: z.union([z.string(), z.number()]).catch(''),
  text_color: z.union([z.string(), z.undefined()]).catch(undefined),
  bgcolor: z.union([z.string(), z.null()]).catch(null),
  text_size: z.union([z.string(), z.undefined()]).catch(undefined),
  text_halign: z.union([z.string(), z.undefined()]).catch(undefined),
  text_valign: z.union([z.string(), z.undefined()]).catch(undefined),
  tooltip: z.union([z.string(), z.undefined()]).catch(undefined),
  merged: z
    .union([z.object({ endColumn: z.number(), endRow: z.number() }), z.undefined()])
    .catch(undefined),
})

const engineTablePropsSchema = z.object({
  position: z.string().catch('top_right'),
  columns: z.number().catch(0),
  rows: z.number().catch(0),
  bgcolor: z.union([z.string(), z.null()]).catch(null),
  border_color: z.union([z.string(), z.null()]).catch(null),
  border_width: z.union([z.number(), z.undefined()]).catch(undefined),
  frame_color: z.union([z.string(), z.null()]).catch(null),
  frame_width: z.union([z.number(), z.undefined()]).catch(undefined),
  text_color: z.union([z.string(), z.null(), z.undefined()]).catch(undefined),
  text_size: z.union([z.string(), z.null(), z.undefined()]).catch(undefined),
})

/** The engine keys its cell map "column,row"; anything else is not a cell. */
function parseCellKey(key: string): { column: number; row: number } | undefined {
  const parts = key.split(',')
  if (parts.length !== 2) {
    return undefined
  }
  const column = Number(parts[0])
  const row = Number(parts[1])
  if (!Number.isInteger(column) || !Number.isInteger(row) || column < 0 || row < 0) {
    return undefined
  }
  return { column, row }
}

function toTableView(drawing: Drawing): PineTableView | undefined {
  const props = engineTablePropsSchema.safeParse(drawing.props)
  if (!props.success) {
    return undefined
  }
  // The engine holds the cells in a Map; after any JSON round trip
  // the same data arrives as a plain object. Both carry "column,row"
  // keys, so the projection reads entries either way.
  const rawCells: unknown = drawing.props['cells']
  const entries: ReadonlyArray<readonly [string, unknown]> =
    rawCells instanceof Map
      ? [...rawCells.entries()]
      : rawCells !== null && typeof rawCells === 'object'
        ? Object.entries(rawCells)
        : []
  const cells: PineTableCellView[] = []
  for (const [key, raw] of entries) {
    const position = parseCellKey(key)
    if (!position) {
      continue
    }
    const parsed = engineTableCellSchema.safeParse(raw)
    if (!parsed.success) {
      continue
    }
    const cell = parsed.data
    cells.push({
      column: position.column,
      row: position.row,
      text: String(cell.text),
      ...(cell.text_color !== undefined ? { textColor: cell.text_color } : {}),
      ...(cell.bgcolor !== null ? { backgroundColor: cell.bgcolor } : {}),
      ...(cell.text_size !== undefined ? { textSize: cell.text_size } : {}),
      ...(cell.text_halign !== undefined ? { textHAlign: cell.text_halign } : {}),
      ...(cell.text_valign !== undefined ? { textVAlign: cell.text_valign } : {}),
      ...(cell.tooltip !== undefined && cell.tooltip !== '' ? { tooltip: cell.tooltip } : {}),
      ...(cell.merged !== undefined
        ? { mergedEndColumn: cell.merged.endColumn, mergedEndRow: cell.merged.endRow }
        : {}),
    })
  }
  cells.sort((a, b) => a.row - b.row || a.column - b.column)
  // A table whose declared size went missing still has the size its
  // cells (and their merges) span; the grid is never smaller than the
  // content it must show.
  let columns = props.data.columns
  let rows = props.data.rows
  for (const cell of cells) {
    columns = Math.max(columns, (cell.mergedEndColumn ?? cell.column) + 1)
    rows = Math.max(rows, (cell.mergedEndRow ?? cell.row) + 1)
  }
  return {
    id: drawing.id,
    position: props.data.position,
    columns,
    rows,
    ...(props.data.bgcolor !== null ? { backgroundColor: props.data.bgcolor } : {}),
    ...(props.data.border_color !== null ? { borderColor: props.data.border_color } : {}),
    ...(props.data.border_width !== undefined ? { borderWidth: props.data.border_width } : {}),
    ...(props.data.frame_color !== null ? { frameColor: props.data.frame_color } : {}),
    ...(props.data.frame_width !== undefined ? { frameWidth: props.data.frame_width } : {}),
    ...(props.data.text_color !== null && props.data.text_color !== undefined
      ? { textColor: props.data.text_color }
      : {}),
    ...(props.data.text_size !== null && props.data.text_size !== undefined
      ? { textSize: props.data.text_size }
      : {}),
    cells,
  }
}

function toTableViews(drawings: readonly Drawing[]): PineTableView[] {
  const tables: PineTableView[] = []
  for (const drawing of drawings) {
    if (drawing.kind !== 'table') {
      continue
    }
    const view = toTableView(drawing)
    if (view) {
      tables.push(view)
    }
  }
  return tables
}

// The optional fields degrade individually (catch) instead of sinking
// the whole trade; only the priced core and the direction are mandatory.
const engineTradeSchema = z.object({
  entryTime: z.number(),
  entryPrice: z.number(),
  exitTime: z.number(),
  exitPrice: z.number(),
  qty: z.number(),
  pnl: z.number(),
  direction: z.enum(['long', 'short']),
  id: z.string().catch(''),
  entryId: z.union([z.string(), z.undefined()]).catch(undefined),
  exitId: z.union([z.string(), z.undefined()]).catch(undefined),
  entryBarIndex: z.union([z.number(), z.undefined()]).catch(undefined),
  exitBarIndex: z.union([z.number(), z.undefined()]).catch(undefined),
})

function toTradeView(trade: EngineTradeLike): PineTradeView | undefined {
  const parsed = engineTradeSchema.safeParse(trade)
  if (!parsed.success) {
    return undefined
  }
  const sound = parsed.data
  return {
    id: sound.id,
    direction: sound.direction,
    entryTimeMs: sound.entryTime,
    entryPrice: sound.entryPrice,
    exitTimeMs: sound.exitTime,
    exitPrice: sound.exitPrice,
    qty: sound.qty,
    pnl: sound.pnl,
    ...(sound.entryId !== undefined ? { entryId: sound.entryId } : {}),
    ...(sound.exitId !== undefined ? { exitId: sound.exitId } : {}),
    ...(sound.entryBarIndex !== undefined ? { entryBarIndex: sound.entryBarIndex } : {}),
    ...(sound.exitBarIndex !== undefined ? { exitBarIndex: sound.exitBarIndex } : {}),
  }
}

function emptyResult(
  compiled: Compiled,
  startedAt: number,
  properties: readonly PinePropertyView[],
): PineRunResult {
  return {
    protocolVersion: PINE_PROTOCOL_VERSION,
    meta: compiled.meta
      ? { kind: compiled.meta.kind, title: compiled.meta.title, overlay: compiled.meta.overlay }
      : undefined,
    inputs: compiled.inputs.map(toInputView),
    properties,
    series: [],
    fills: [],
    drawings: [],
    drawingsTotal: 0,
    drawingsCapped: false,
    tables: [],
    trades: [],
    openPosition: undefined,
    summary: undefined,
    equity: [],
    errors: [...withRequestDataLimitations(compiled.errors.map(toErrorView))],
    warnings: [],
    logs: [],
    logsTotal: 0,
    logsCapped: false,
    barsProcessed: 0,
    elapsedMs: Date.now() - startedAt,
  }
}

function projectResult(
  compiled: Compiled,
  result: SimResult,
  startedAt: number,
  properties: readonly PinePropertyView[],
  lean = false,
): PineRunResult {
  const trades: PineTradeView[] = []
  for (const raw of result.trades as EngineTradeLike[]) {
    const view = toTradeView(raw)
    if (view) {
      trades.push(view)
    }
  }
  const fills: PineFillView[] = result.fills.map((fill) => ({
    plotId1: fill.plotId1,
    plotId2: fill.plotId2,
    color: fill.color,
    title: fill.title,
    ...(fill.colors !== undefined ? { colors: fill.colors } : {}),
  }))
  const position = result.position
  return {
    protocolVersion: PINE_PROTOCOL_VERSION,
    meta: compiled.meta
      ? { kind: compiled.meta.kind, title: compiled.meta.title, overlay: compiled.meta.overlay }
      : undefined,
    inputs: compiled.inputs.map(toInputView),
    properties,
    // A lean (batch) run drops the render payload where it is built:
    // plots, fills, drawings, tables and logs are per-candidate weight
    // a batch consumer never reads, and not building the views is the
    // cheapest part of not shipping them.
    series: lean ? [] : result.series.map(toSeriesView),
    fills: lean ? [] : fills,
    // The newest drawings survive the cap, as on TradingView: a
    // script that floods early bars with boundary lines and draws
    // its real objects on the last bar (HALDRO's profile boxes, S/R
    // Zones' labels) must not have the flood crowd the payload out.
    drawings: lean ? [] : result.drawings.slice(-MAX_SCRIPT_DRAWINGS).map(toDrawingView),
    drawingsTotal: result.drawings.length,
    drawingsCapped: result.drawings.length > MAX_SCRIPT_DRAWINGS,
    // Tables project from the full drawing list, not the capped one:
    // the cap exists for chart objects, and a script's few tables must
    // not fall off it behind hundreds of lines and labels.
    tables: lean ? [] : toTableViews(result.drawings),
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
    errors: [...withRequestDataLimitations(result.errors.map(toErrorView))],
    // The engine names every argument it does not implement and so
    // ignored; those belong with the run's other diagnostics instead
    // of being dropped here, or a script would silently lose the
    // output those arguments shaped.
    warnings: [
      ...result.warnings,
      ...result.droppedArguments.map((dropped) => `Ignored unsupported argument: ${dropped}`),
    ],
    // The console reads the tail of a chatty script, not its first
    // thousand lines: the most recent entries survive the cap, and
    // the total beside it keeps the cut visible.
    logs: lean ? [] : result.logs.slice(-MAX_PINE_LOG_ENTRIES).map(toLogView),
    logsTotal: result.logs.length,
    logsCapped: result.logs.length > MAX_PINE_LOG_ENTRIES,
    barsProcessed: result.barsProcessed,
    elapsedMs: Date.now() - startedAt,
  }
}

/**
 * Everything a run needs before it can execute, done once: the
 * session, the chart setup from the derived symbol facts, the host
 * data and the compile. Split from the execution so a batch consumer
 * can prepare once and execute per candidate (pine-session-runner.ts)
 * without a second copy of this setup — the copy is how the
 * prototype of that runner first produced fills rounded to the
 * engine's default mintick: it set the chart without the derived
 * symbol info, and only the one shared setup keeps that from
 * recurring.
 */
export function preparePineRun(request: PineRunRequest): PreparedPineRun {
  const session = new Session()
  // The syminfo host stub: the engine defaults (mintick 0.01, type
  // 'stock', empty base currency) are wrong by instrument class, so
  // the facts are derived from the symbol and the run's own tape,
  // with the host's explicit facts winning field by field.
  const priceSample = request.candles
    .slice(-200)
    .flatMap((candle) => [candle.open, candle.high, candle.low, candle.close])
  const symbolInfo = mergedPineSymbolInfo(request.symbol, priceSample, request.symbolInfo)
  session.setChart({
    symbol: request.symbol,
    timeframe: request.timeframe,
    ...(symbolInfo as Partial<ChartSettings>),
  })

  // Host data goes in before compile: the session keeps the
  // securities and rates and re-applies them to every run context,
  // and the compile dry run already sees the currency rates. The
  // engine keys securities by the exact spelling the script asks
  // with, so the host supplies them under the requested spelling.
  for (const security of request.hostData?.securities ?? []) {
    session.provideData(
      security.symbol,
      security.timeframe,
      security.candles.map((candle) => ({ ...candle })),
    )
  }
  for (const rate of request.hostData?.currencyRates ?? []) {
    session.provideCurrencyRate(
      rate.from,
      rate.to,
      rate.samples.map((sample) => ({ ...sample })),
    )
  }
  // A stable-quoted chart accounts in the token (USDT), but hosts
  // supply their rates in the fiat the token stands for (USD): the
  // engine looks the conversion up under the chart's own currency,
  // so without this bridge a supplied USD rate would never match a
  // USDT chart and the conversion would silently not happen. A rate
  // supplied under the token's own code wins — the bridge only fills
  // a pair nobody supplied.
  const chartCurrency = symbolInfo.currency
  const anchor = chartCurrency !== undefined ? dollarStableAnchor(chartCurrency) : undefined
  if (chartCurrency !== undefined && anchor !== undefined && chartCurrency !== anchor) {
    for (const rate of request.hostData?.currencyRates ?? []) {
      if (rate.from !== anchor) {
        continue
      }
      const supplied = (request.hostData?.currencyRates ?? []).some(
        (candidate) => candidate.from === chartCurrency && candidate.to === rate.to,
      )
      if (!supplied) {
        session.provideCurrencyRate(
          chartCurrency,
          rate.to,
          rate.samples.map((sample) => ({ ...sample })),
        )
      }
    }
  }

  const compiledAttempt = from(() =>
    session.compile(request.source, {
      libraries: request.libraries ?? {},
    }),
  )
  if (!compiledAttempt.ok) {
    return { kind: 'parse-failure', error: compiledAttempt.error }
  }
  const compiled: Compiled = compiledAttempt.value

  const { applied, views } = appliedProperties(compiled, request.properties)

  if (compiled.errors.some((error) => error.severity === 'error')) {
    return { kind: 'compile-errors', compiled, propertyViews: views }
  }

  // The max_bars_back floor: the engine's stub would let a constant
  // read past a declared buffer return values TradingView refuses
  // (RE10143), so the run is refused here instead — the static subset
  // the app can prove without touching the engine.
  const violation = maxBarsBackViolation(request.source)
  if (violation !== undefined) {
    return { kind: 'max-bars-back', compiled, propertyViews: views, violation }
  }

  // The inputs a request may override and the defaults a batch
  // execution re-seeds from: every non-source input. Source inputs
  // are excluded from both — their value is a series, the input view
  // can only report a scalar projection of it, and the engine has no
  // host override for them (a numeric override constant-folds the
  // series, a string nulls it), so the scripted default is the only
  // correct value.
  const overridableIds = new Set<string>()
  const inputDefaults: Record<string, PineInputValue> = {}
  for (const input of compiled.inputs) {
    if (input.type === 'source') {
      continue
    }
    overridableIds.add(input.id)
    const parsed = inputValueSchema.safeParse(input.default)
    if (parsed.success) {
      inputDefaults[input.id] = parsed.data
    }
  }
  return {
    kind: 'ready',
    session,
    compiled,
    propertyViews: views,
    appliedProperties: applied,
    overridableIds,
    inputDefaults,
  }
}

/**
 * Execute a prepared run against one request. `startedAt` is the
 * caller's clock start (the single-run path starts it before the
 * prepare, so its elapsed time still covers the compile).
 *
 * `resetInputs` is the batch contract: a session that already ran
 * keeps its input values, so a reused session is re-seeded with
 * every input's default before the request's overrides go on —
 * without it, a candidate that omits an input would inherit the
 * previous candidate's value for it. A fresh session starts at the
 * defaults already, so the single-run path passes false and keeps
 * its original setInputs behaviour.
 */
export function executePineRun(
  prepared: PreparedPineRun,
  request: PineRunRequest,
  startedAt: number,
  resetInputs: boolean,
): PineRunResult {
  if (prepared.kind === 'parse-failure') {
    return {
      protocolVersion: PINE_PROTOCOL_VERSION,
      meta: undefined,
      inputs: [],
      properties: [],
      series: [],
      fills: [],
      drawings: [],
      drawingsTotal: 0,
      drawingsCapped: false,
      tables: [],
      trades: [],
      openPosition: undefined,
      summary: undefined,
      equity: [],
      errors: [exceptionError('parse', prepared.error)],
      warnings: [],
      logs: [],
      logsTotal: 0,
      logsCapped: false,
      barsProcessed: 0,
      elapsedMs: Date.now() - startedAt,
    }
  }
  if (prepared.kind === 'compile-errors') {
    return emptyResult(prepared.compiled, startedAt, prepared.propertyViews)
  }
  if (prepared.kind === 'max-bars-back') {
    const base = emptyResult(prepared.compiled, startedAt, prepared.propertyViews)
    return { ...base, errors: [...base.errors, maxBarsBackError(prepared.violation)] }
  }

  // Overrides apply by engine input id; unknown ids are dropped rather
  // than handed to the engine, and source inputs are dropped too (see
  // preparePineRun for why). The chart's own override builder has
  // always skipped them for this reason; enforcing it here, at the one
  // funnel every run passes through, keeps batch consumers
  // (walk-forward above all, which materialises the full input record)
  // from silently running every candidate on a constant series.
  const overrides: Record<string, PineInputValue> = {}
  for (const [id, value] of Object.entries(request.inputs)) {
    if (prepared.overridableIds.has(id)) {
      overrides[id] = value
    }
  }
  if (resetInputs) {
    prepared.session.setInputs({ ...prepared.inputDefaults, ...overrides })
  } else if (Object.keys(overrides).length > 0) {
    prepared.session.setInputs(overrides)
  }

  // Properties must be set before the run: the engine seeds the
  // account from them at declaration, so there is no post-hoc fix-up.
  if (Object.keys(prepared.appliedProperties).length > 0) {
    prepared.session.setProperties({ ...prepared.appliedProperties })
  }

  const runAttempt = from(() =>
    prepared.session.runHistory(
      request.candles.map((candle) => ({
        time: candle.time,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
        volume: candle.volume,
      })),
    ),
  )
  if (!runAttempt.ok) {
    const base = emptyResult(prepared.compiled, startedAt, prepared.propertyViews)
    return { ...base, errors: [...base.errors, exceptionError('runtime', runAttempt.error)] }
  }
  return projectResult(
    prepared.compiled,
    runAttempt.value,
    startedAt,
    prepared.propertyViews,
    request.lean === true,
  )
}

/**
 * Run one script over the given candles. Never throws for script-level
 * problems: compile and runtime failures come back as error views.
 */
export function runPineScript(request: PineRunRequest): PineRunResult {
  const startedAt = Date.now()
  return executePineRun(preparePineRun(request), request, startedAt, false)
}
