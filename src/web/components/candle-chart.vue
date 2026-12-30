<script setup lang="ts">
// The chart is imperative and owns its DOM subtree inside the container
// div; Vue owns everything around it.
import {
  CandlestickSeries,
  createChart,
  createSeriesMarkers,
  LineStyle,
  PriceScaleMode,
  TickMarkType,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type LineWidth,
  type Logical,
  type TickMarkFormatter,
  type Time,
  type TimeFormatterFn,
  type UTCTimestamp,
} from "lightweight-charts"
import { from } from "super-result"
import { computed, onMounted, onUnmounted, ref, watch } from "vue"

import type { Candle } from "../../shared/candle.js"
import {
  buildDrawingRenderItems,
  DEFAULT_DRAWING_COLOR,
  FIB_LABEL_MIN_PITCH_PX,
  hitTestDrawingItems,
  hitTestDrawingItemsAlongSegment,
  MAX_BRUSH_POINTS,
  snapAnchorToOHLC,
  type Drawing,
  type DrawingAnchor,
  type DrawingPart,
  type DrawingView,
} from "../../shared/drawing.js"
import type { PineCandle, PineSeriesView } from "../../shared/pine.js"
import brandMarkUrl from "../assets/dachart-mark.svg"
import { CHART_FONT_FAMILY, CHART_FONT_SIZE_PX, CHART_THEME } from "../chart-theme"
import {
  formatCountdown,
  formatDayTick,
  formatFullDate,
  formatTimeLabel,
  lastValueVisibility,
  visibleExtremes,
  type ResolvedScaleSettings,
} from "../chart-scale"
import { ManualDrawingsPrimitive, type ManualDrawingStore } from "../drawings/manual-drawings"
import { i18n, intlLocale } from "../i18n"
import { PlotSeriesManager } from "../pine/chart-series"
import { readableTextOn } from "../pine/label-contrast"
import {
  applyVisibleTimeRange,
  readVisibleTimeRange,
  type VisibleTimeRange,
} from "../pine/pane-range"
import {
  pineTextSizePx,
  ScriptGraphicsPrimitive,
  type GraphicsItem,
  type GraphicsStore,
} from "../pine/script-graphics"
import type { SeriesScaleAssignment } from "../pine/series-scale"
import type { TradeMarker } from "../pine/trade-markers"
import { WATERMARK_TIME_AXIS_PX, watermarkInsets } from "../pine/watermark-insets"
import type { DrawingTool } from "../stores/drawing-store"

export type { TradeMarker } from "../pine/trade-markers"

/** The bar under the crosshair, in displayed-series values. */
export interface HoverBar {
  readonly timeMs: number
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
}

/** Resolved axis settings for one pane (defaults applied by the parent). */
export type ScaleSettings = ResolvedScaleSettings

/** A long-press / right-click on an axis, in client coordinates. */
export interface AxisMenuRequest {
  readonly kind: "price" | "time"
  readonly x: number
  readonly y: number
}

interface Props {
  candles: readonly Candle[]
  liveCandle?: Candle | undefined
  height?: number | undefined
  /** Fill the parent flex column instead of using the fixed height. */
  fillHeight?: boolean | undefined
  /**
   * Grow past the fixed height to fill the parent flex column when
   * the column is taller (the desktop stage is as tall as the
   * drawing toolbar beside it), but never shrink below the fixed
   * height: the fixed height stays the floor the stack model owns.
   */
  growHeight?: boolean | undefined
  plotSeries?: readonly PineSeriesView[] | undefined
  /** The same candles in engine shape, for plot-series time alignment. */
  plotCandles?: readonly PineCandle[] | undefined
  /** Scale assignment per plot series, computed by the parent from
   * each study's declared scale and magnitudes. Keyed by the view
   * object: series ids repeat across a pane's merged studies. */
  plotScaleAssignments?: ReadonlyMap<PineSeriesView, SeriesScaleAssignment> | undefined
  /** The candles each plot series' own run computed on, keyed by the
   * view object like the scale assignments: merged studies can hold
   * different history depths, and a series must align to its own
   * run's bars, not the first study's. */
  plotCandlesBySeries?: ReadonlyMap<PineSeriesView, readonly PineCandle[]> | undefined
  /**
   * The pane symbol's stream freshness, drawn as a dot in the plot's
   * bottom-right corner: inside the chart it stays with the pane it
   * describes, clear of the axis chips on its right and the time axis
   * below. Absent for panes whose market has no stream to report.
   */
  liveStatus?: { active: boolean; title: string; ariaLabel: string } | undefined
  /**
   * The DaChart watermark engraved in the plot's bottom-right
   * corner: small, monochrome and quiet against the background, the
   * way an etched maker's mark sits on glass. Absent on helper
   * charts (results, tester) that are not the chart a user reads.
   */
  watermark?: boolean | undefined
  graphicsItems?: readonly GraphicsItem[] | undefined
  graphicsBarTimes?: readonly number[] | undefined
  tradeMarkers?: readonly TradeMarker[] | undefined
  /**
   * The trade the user last jumped to from the tester: its entry
   * and exit markers place and paint with priority, so the jump
   * always lands on labelled points.
   */
  focusedTrade?: { entryTimeMs: number; exitTimeMs: number } | undefined
  /** The debugger's halted bar: marked, with the crosshair parked on it. */
  debugBarTimeMs?: number | undefined
  /** This pane's manual drawings, already filtered to the pane. */
  drawings?: readonly Drawing[] | undefined
  drawingTool?: DrawingTool | undefined
  magnet?: boolean | undefined
  selectedDrawingId?: string | undefined
  paneIndex?: number | undefined
  scaleSettings?: ScaleSettings | undefined
  /** The pane timeframe's bar length: the bar countdown's yardstick. */
  barDurationMs?: number | undefined
  /** Replay pick mode: the next plot click names its bar instead of
   * touching drawings, so arming a replay start cannot draw or drag. */
  pickMode?: boolean | undefined
}

const props = withDefaults(defineProps<Props>(), { height: 320 })

const emit = defineEmits<{
  crosshair: [bar: HoverBar | undefined]
  rangeChange: [range: VisibleTimeRange | null]
  axisWidth: [width: number]
  axisMenu: [request: AxisMenuRequest]
  drawingAdd: [drawing: Drawing]
  drawingUpdate: [drawing: Drawing]
  drawingSelect: [id: string | undefined]
  drawingDeleteSelected: []
  drawingRemove: [id: string]
  /** One eraser stroke is bracketed by this pair: it removes one
   * drawing per drawingRemove emit, and the pair lets the consumer
   * treat the whole stroke as the single action it is. */
  drawingEraseStart: []
  drawingEraseEnd: []
  drawingToolChange: [tool: DrawingTool]
  /** The bar a pick-mode click landed on, as its open time. */
  barPick: [timeMs: number]
}>()

const container = ref<HTMLDivElement | undefined>(undefined)
let _chart: IChartApi | undefined
let _series: ISeriesApi<"Candlestick"> | undefined
let _resizeObserver: ResizeObserver | undefined
/** The size the chart widget was last told to paint at; the size
 * sync compares the container against it, because the widget's
 * painted size is what the watermark parks against. */
let _appliedWidth = 0
let _appliedHeight = 0
let _sizeSyncFrame: number | undefined
let _lastBarTimeMs = 0
let _appliedFirstTimeMs: number | undefined
let _appliedCount = 0
let _lastAxisWidth = -1
let _manager: PlotSeriesManager | undefined
let _debugMarkersPlugin: ISeriesMarkersPluginApi<Time> | undefined
let _highLine: IPriceLine | undefined
let _lowLine: IPriceLine | undefined
let _countdownTimer: ReturnType<typeof setInterval> | undefined

const _countdownText = ref("")
const _countdownTop = ref(0)
const _countdownWidth = ref(0)
const _liveDotRight = ref(0)
const _liveDotBottom = ref(0)
// The watermark's right inset is a fixed number (see
// watermark-insets): it depends only on pane-level state -- the price
// scale's side and whether the live dot holds the corner -- never on
// the chart's live geometry, so ticks and resizes cannot move the
// mark sideways. Its bottom inset is built from the time-axis
// strip's measured height, because that height is set by the axis
// font metrics of the device rendering the chart: a constant
// measured on one machine parks the mark off the plot's bottom edge
// on another. The measurement is refreshed whenever the chart's size
// settles (see syncChartSize), never per tick.
const _axisHeightPx = ref(WATERMARK_TIME_AXIS_PX)
const _watermarkInsets = computed(() =>
  watermarkInsets(activeScaleSide(), props.liveStatus !== undefined, _axisHeightPx.value),
)

const DEBUG_ACCENT = "#9a8ac6"
let _barColors: ReadonlyMap<number, string> = new Map()
const _graphicsStore: GraphicsStore = { items: [], barTimesSec: [] }
let _bottomPrimitive: ScriptGraphicsPrimitive | undefined
let _topPrimitive: ScriptGraphicsPrimitive | undefined
const _markerLabelStore: GraphicsStore = { items: [], barTimesSec: [] }
let _markerLabelPrimitive: ScriptGraphicsPrimitive | undefined
let _plotMarkerLabels: readonly GraphicsItem[] = []
let _tradeMarkers: readonly GraphicsItem[] = []

// Pointer drags run against a local render-only override map and are
// emitted once, on pointerup.
const _drawingStore: ManualDrawingStore = { items: [] }
let _drawingPrimitive: ManualDrawingsPrimitive | undefined
let _draft: Drawing | undefined
/** True once the first click of a click-click creation has landed. */
let _draftAwaitingSecondClick = false
let _draftStartPixel: { x: number; y: number } | undefined
const _dragOverrides = new Map<string, Drawing>()

interface DragState {
  readonly id: string
  readonly part: DrawingPart
  /** The pointer anchor where the drag started (unsnapped). */
  readonly start: DrawingAnchor
  readonly original: Drawing
  moved: boolean
}

let _drag: DragState | undefined
/** The draft's current end under the pointer, for Enter/double-click finish. */
let _lastDraftAnchor: DrawingAnchor | undefined

interface BrushStroke {
  readonly id: string
  readonly points: DrawingAnchor[]
}

let _brushStroke: BrushStroke | undefined
let _brushLastPixel: { x: number; y: number } | undefined
/** Below this pointer travel a move adds no point: the stroke stays
 * light without losing its shape. */
const BRUSH_MIN_STEP_PX = 2

let _eraseLast: { x: number; y: number } | undefined
let _erasePointerType = "mouse"
/** Render items lag one prop round-trip behind an erase emit, so the
 * ids already wiped in this drag are remembered locally and skipped. */
const _erasedThisDrag = new Set<string>()

// CSS has no eraser cursor; a small outline glyph stands in for one.
const ERASER_CURSOR = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24'%3E%3Cpath d='M5 16 L14 7 L20 13 L15 19 L10 19 L5 16 Z' fill='none' stroke='%23e8e6f0' stroke-width='1.5'/%3E%3C/svg%3E") 5 19, crosshair`

function chartCursor(): string {
  if (props.pickMode) {
    return "crosshair"
  }
  const tool = activeTool()
  if (tool === "eraser") {
    return ERASER_CURSOR
  }
  return tool === "cursor" ? "default" : "crosshair"
}

function activeTool(): DrawingTool {
  return props.drawingTool ?? "cursor"
}

function brushPreview(): Drawing | undefined {
  const stroke = _brushStroke
  const head = stroke?.points[0]
  const tail = stroke?.points[stroke.points.length - 1]
  if (!stroke || !head || !tail || stroke.points.length < 2) {
    return undefined
  }
  return {
    id: stroke.id,
    paneIndex: props.paneIndex ?? 0,
    kind: "brush",
    anchors: [head, tail],
    points: stroke.points,
    color: DEFAULT_DRAWING_COLOR,
  }
}

function renderedDrawings(): readonly Drawing[] {
  const base = (props.drawings ?? []).map((drawing) => _dragOverrides.get(drawing.id) ?? drawing)
  const withDraft = _draft ? [...base, _draft] : base
  const preview = brushPreview()
  return preview ? [...withDraft, preview] : withDraft
}

/** The logical index of a time, projected into the whitespace the
 * same way timeAtX projects clicks out of it. */
function timeToLogicalIndex(timeMs: number): number | undefined {
  const candles = props.candles
  const first = candles[0]
  const last = candles[candles.length - 1]
  if (!first || !last) {
    return undefined
  }
  const stepMs = candles.length > 1 ? Math.max(1, (candles[1]?.timeMs ?? 0) - first.timeMs) : 60_000
  if (timeMs <= first.timeMs) {
    return (timeMs - first.timeMs) / stepMs
  }
  if (timeMs >= last.timeMs) {
    return candles.length - 1 + (timeMs - last.timeMs) / stepMs
  }
  let lo = 0
  let hi = candles.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    const midTime = candles[mid]?.timeMs ?? 0
    if (midTime <= timeMs) {
      lo = mid
    } else {
      hi = mid
    }
  }
  const loTime = candles[lo]?.timeMs ?? first.timeMs
  const hiTime = candles[hi]?.timeMs ?? last.timeMs
  const span = hiTime - loTime
  return span > 0 ? lo + (timeMs - loTime) / span : lo
}

function refreshDrawingItems(): void {
  if (!_chart || !_series || !container.value) {
    return
  }
  const timeScale = _chart.timeScale()
  // The chart can be mid-teardown here; an unreadable spacing reads as 0.
  const spacing = from(() => timeScale.options().barSpacing)
  const barSpacing = spacing.ok ? spacing.value : 0
  const series = _series
  const view: DrawingView = {
    // The library maps only loaded-bar times to pixels; whitespace
    // anchors resolve through their projected logical index instead,
    // so a drawing in the whitespace stays drawn and selectable.
    timeToX: (timeSec) => {
      const direct = timeScale.timeToCoordinate(timeSec as UTCTimestamp)
      if (direct !== null) {
        return direct
      }
      const logical = timeToLogicalIndex(timeSec * 1000)
      return logical === undefined ? null : timeScale.logicalToCoordinate(logical as Logical)
    },
    priceToY: (price) => series.priceToCoordinate(price),
    width: container.value.clientWidth,
    height: container.value.clientHeight,
    showFibLabels: barSpacing >= FIB_LABEL_MIN_PITCH_PX,
  }
  _drawingStore.items = buildDrawingRenderItems(renderedDrawings(), view, props.selectedDrawingId)
  _drawingPrimitive?.requestRedraw()
}

/**
 * Lock the chart's own scroll/scale while a drawing tool is active or a
 * drag/draft is in progress, so pointer gestures belong to the drawings.
 */
function applyInteractionLock(): void {
  if (!_chart) {
    return
  }
  const locked = activeTool() !== "cursor" || _drag !== undefined || _draft !== undefined
  _chart.applyOptions({ handleScroll: !locked, handleScale: !locked })
}

function snapTimeToCandle(timeMs: number): number {
  let best: number | undefined
  for (const candle of props.candles) {
    if (best === undefined || Math.abs(candle.timeMs - timeMs) < Math.abs(best - timeMs)) {
      best = candle.timeMs
    }
  }
  return best ?? timeMs
}

/**
 * Snap to a bar only when the point sits over that bar's own slot:
 * whitespace anchors (before the first bar, after the last) keep
 * their projected time instead of being yanked onto the edge bar.
 */
function snapTimeNear(timeMs: number): number {
  const candles = props.candles
  const first = candles[0]
  const second = candles[1]
  if (!first || !second) {
    return timeMs
  }
  const stepMs = second.timeMs - first.timeMs
  const snapped = snapTimeToCandle(timeMs)
  return Math.abs(snapped - timeMs) <= stepMs / 2 ? snapped : timeMs
}

/**
 * The time at a plot x, extrapolated into the whitespace outside the
 * loaded bars: the library returns null there, but a drawing must be
 * placeable anywhere on the plot (TradingView allows it), and on
 * sparse timeframes most of the plot is whitespace before the first
 * bar. The logical index still resolves there, so the time is
 * projected from the nearest bar with the series' own bar spacing.
 */
function timeAtX(x: number): number | undefined {
  if (!_chart) {
    return undefined
  }
  const timeScale = _chart.timeScale()
  const direct = timeScale.coordinateToTime(x)
  if (direct !== null && typeof direct === "number") {
    return direct
  }
  const logical = timeScale.coordinateToLogical(x)
  const candles = props.candles
  if (logical === null || candles.length === 0) {
    return undefined
  }
  const first = candles[0]
  const last = candles[candles.length - 1]
  if (!first || !last) {
    return undefined
  }
  const stepMs = candles.length > 1 ? Math.max(1, (candles[1]?.timeMs ?? 0) - first.timeMs) : 60_000
  const index = Math.round(logical)
  if (index < 0) {
    return Math.floor((first.timeMs + index * stepMs) / 1000)
  }
  if (index >= candles.length) {
    return Math.floor((last.timeMs + (index - candles.length + 1) * stepMs) / 1000)
  }
  const bar = candles[index]
  return bar ? Math.floor(bar.timeMs / 1000) : undefined
}

/** `raw` skips the magnet snap: drag deltas must not snap. */
function pixelToAnchor(x: number, y: number, raw = false): DrawingAnchor | undefined {
  if (!_chart || !_series) {
    return undefined
  }
  const time = timeAtX(x)
  const price = _series.coordinateToPrice(y)
  if (time === undefined || price === null) {
    return undefined
  }
  // Snapping is the magnet's job alone: with the magnet off, an anchor
  // lands where the pointer is (TradingView behaves the same), which
  // also leaves the whitespace right of the last bar placeable.
  if (raw || !props.magnet) {
    return { timeMs: time * 1000, price }
  }
  return snapAnchorToOHLC({ timeMs: snapTimeNear(time * 1000), price }, props.candles)
}

/**
 * The starting target/stop distance for a fresh position: a fixed
 * slice of the visible price range, so the zones open at a usable
 * size on any symbol and timeframe. The user drags from there.
 */
function positionDefaultDistance(): number {
  if (!_chart || !_series) {
    return 0
  }
  const paneHeight = _chart.panes()[0]?.getHeight() ?? 0
  const top = _series.coordinateToPrice(0)
  const bottom = _series.coordinateToPrice(paneHeight)
  if (top === null || bottom === null || paneHeight <= 0) {
    return 0
  }
  return Math.abs(top - bottom) * 0.08
}

function positionDefaults(
  kind: "position-long" | "position-short",
  entry: number,
): { targetPrice: number; stopPrice: number } {
  const distance = positionDefaultDistance()
  const direction = kind === "position-long" ? 1 : -1
  return {
    targetPrice: entry + direction * distance,
    stopPrice: entry - direction * distance,
  }
}

function containerPixel(event: PointerEvent): { x: number; y: number } {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

let _pressTimer: ReturnType<typeof setTimeout> | undefined
let _pressStart: { x: number; y: number } | undefined
let _pressKind: "price" | "time" | undefined

/** Which axis strip a container point falls on, if any. */
function axisZoneAt(x: number, y: number): "price" | "time" | undefined {
  if (!container.value || !_chart) {
    return undefined
  }
  const axisWidth = _chart.priceScale(activeScaleSide()).width()
  if (
    activeScaleSide() === "right" ? x >= container.value.clientWidth - axisWidth : x <= axisWidth
  ) {
    return "price"
  }
  const paneHeight = _chart.panes()[0]?.getHeight() ?? container.value.clientHeight
  if (y >= paneHeight) {
    return "time"
  }
  return undefined
}

function cancelPress(): void {
  if (_pressTimer) {
    clearTimeout(_pressTimer)
    _pressTimer = undefined
  }
  _pressKind = undefined
  _pressStart = undefined
}

function onContextMenu(event: MouseEvent): void {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const zone = axisZoneAt(event.clientX - rect.left, event.clientY - rect.top)
  if (!zone) {
    return
  }
  event.preventDefault()
  emit("axisMenu", { kind: zone, x: event.clientX, y: event.clientY })
}

function cancelDraft(): void {
  _draft = undefined
  _draftAwaitingSecondClick = false
  _draftStartPixel = undefined
  _lastDraftAnchor = undefined
  applyInteractionLock()
  refreshDrawingItems()
}

function completeDraft(anchor: DrawingAnchor): void {
  if (!_draft) {
    return
  }
  const first = _draft.anchors[0]
  // A position's second anchor only sets the box width; its price
  // stays on the entry line wherever the second click lands.
  const second: DrawingAnchor =
    _draft.kind === "position-long" || _draft.kind === "position-short"
      ? { timeMs: anchor.timeMs, price: first.price }
      : anchor
  const finished: Drawing = { ..._draft, anchors: [first, second] }
  _draft = undefined
  _draftAwaitingSecondClick = false
  _draftStartPixel = undefined
  _lastDraftAnchor = undefined
  applyInteractionLock()
  emit("drawingAdd", finished)
  refreshDrawingItems()
}

function onDoubleClick(event: MouseEvent): void {
  if (!_draft || !_draftAwaitingSecondClick) {
    return
  }
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const anchor = pixelToAnchor(event.clientX - rect.left, event.clientY - rect.top)
  if (anchor) {
    completeDraft(anchor)
  }
}

function eraseAlong(x1: number, y1: number, x2: number, y2: number): void {
  // Same coarse-pointer widening as selection: a finger wiping across
  // the chart gets the same forgiving slop as a finger tapping one.
  const tolerance = _erasePointerType === "touch" || _erasePointerType === "pen" ? 3 : 1
  const hits = hitTestDrawingItemsAlongSegment(_drawingStore.items, x1, y1, x2, y2, tolerance)
  for (const id of hits) {
    if (_erasedThisDrag.has(id)) {
      continue
    }
    _erasedThisDrag.add(id)
    emit("drawingRemove", id)
  }
}

function endErase(): void {
  // The end emit fires only for a stroke that actually started, so a
  // stray pointer-cancel outside a stroke cannot close a bracket it
  // never opened.
  if (_eraseLast !== undefined) {
    emit("drawingEraseEnd")
  }
  _eraseLast = undefined
  _erasedThisDrag.clear()
}

function cancelBrushStroke(): void {
  _brushStroke = undefined
  _brushLastPixel = undefined
  applyInteractionLock()
  refreshDrawingItems()
}

function finishBrushStroke(): void {
  const finished = brushPreview()
  _brushStroke = undefined
  _brushLastPixel = undefined
  applyInteractionLock()
  if (finished) {
    emit("drawingAdd", finished)
  }
  refreshDrawingItems()
}

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0 || !_chart) {
    return
  }
  const { x, y } = containerPixel(event)
  const zone = axisZoneAt(x, y)
  if (zone) {
    // The axes are never a drawing surface. A stationary hold opens
    // the axis menu; a drag still belongs to the library's own axis
    // scaling, which these handlers never preventDefault.
    _pressKind = zone
    _pressStart = { x, y }
    _pressTimer = setTimeout(() => {
      if (_pressKind && container.value) {
        const rect = container.value.getBoundingClientRect()
        emit("axisMenu", { kind: _pressKind, x: rect.left + x, y: rect.top + y })
      }
      cancelPress()
    }, 500)
    return
  }
  if (props.pickMode) {
    // The pick is the whole gesture: it resolves to the nearest bar
    // and leaves every drawing and the selection untouched.
    const seconds = timeAtX(x)
    if (seconds !== undefined) {
      emit("barPick", snapTimeToCandle(seconds * 1000))
    }
    return
  }
  const tool = activeTool()
  if (tool === "eraser") {
    // Erasing works on pixels and render items alone; no anchor is
    // needed, so it also works in the whitespace outside the bars.
    _erasePointerType = event.pointerType
    _eraseLast = { x, y }
    emit("drawingEraseStart")
    eraseAlong(x, y, x, y)
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    return
  }
  // A freehand stroke follows the pointer exactly: the magnet must
  // not quantise it onto candle values.
  const anchor = pixelToAnchor(x, y, tool === "brush")
  if (!anchor) {
    return
  }
  if (tool === "brush") {
    _brushStroke = { id: crypto.randomUUID(), points: [anchor] }
    _brushLastPixel = { x, y }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    applyInteractionLock()
    refreshDrawingItems()
    return
  }
  if (tool !== "cursor") {
    if (_draft && _draftAwaitingSecondClick) {
      completeDraft(anchor)
      return
    }
    if (!_draft) {
      _draft = {
        id: crypto.randomUUID(),
        paneIndex: props.paneIndex ?? 0,
        kind: tool,
        anchors: [anchor, anchor],
        color: DEFAULT_DRAWING_COLOR,
        // A position shows its zones from the first click on, so the
        // target/stop defaults are set at creation, not at completion.
        ...(tool === "position-long" || tool === "position-short"
          ? positionDefaults(tool, anchor.price)
          : {}),
      }
      _draftStartPixel = { x, y }
      ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
      applyInteractionLock()
      refreshDrawingItems()
    }
    return
  }
  // A finger needs a wider hit slop than a mouse or drawings cannot
  // be selected on the phone at all; the visuals stay the same size.
  const tolerance = event.pointerType === "touch" || event.pointerType === "pen" ? 3 : 1
  const hit = hitTestDrawingItems(_drawingStore.items, x, y, tolerance)
  if (!hit) {
    emit("drawingSelect", undefined)
    return
  }
  const target = (props.drawings ?? []).find((drawing) => drawing.id === hit.drawingId)
  if (!target) {
    return
  }
  if (props.selectedDrawingId !== hit.drawingId) {
    emit("drawingSelect", hit.drawingId)
  }
  const start = pixelToAnchor(x, y, true)
  if (!start) {
    return
  }
  _drag = { id: hit.drawingId, part: hit.part, start, original: target, moved: false }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  applyInteractionLock()
}

function draggedDrawing(current: DrawingAnchor): Drawing | undefined {
  const drag = _drag
  if (!drag) {
    return undefined
  }
  const original = drag.original
  const [first, second] = original.anchors
  const isPosition = original.kind === "position-long" || original.kind === "position-short"
  if (isPosition && drag.part === "target") {
    return { ...original, targetPrice: current.price }
  }
  if (isPosition && drag.part === "stop") {
    return { ...original, stopPrice: current.price }
  }
  if (drag.part === "body") {
    const deltaTime = current.timeMs - drag.start.timeMs
    const deltaPrice = current.price - drag.start.price
    // Bar-quantised movement is the magnet's doing, like placement.
    const shiftTime = (timeMs: number): number =>
      props.magnet ? snapTimeNear(timeMs + deltaTime) : timeMs + deltaTime
    if (original.kind === "brush" && original.points) {
      // Every point rides the same delta, so the stroke keeps its shape.
      const points = original.points.map((point) => ({
        timeMs: shiftTime(point.timeMs),
        price: point.price + deltaPrice,
      }))
      const head = points[0]
      const tail = points[points.length - 1]
      return head && tail ? { ...original, points, anchors: [head, tail] } : original
    }
    return {
      ...original,
      anchors: [
        { timeMs: shiftTime(first.timeMs), price: first.price + deltaPrice },
        { timeMs: shiftTime(second.timeMs), price: second.price + deltaPrice },
      ],
      ...(isPosition && original.targetPrice !== undefined
        ? { targetPrice: original.targetPrice + deltaPrice }
        : {}),
      ...(isPosition && original.stopPrice !== undefined
        ? { stopPrice: original.stopPrice + deltaPrice }
        : {}),
    }
  }
  if (isPosition && drag.part === "anchor-0") {
    // The entry point moves; the far corner keeps its time and
    // follows the entry price so the box stays rectangular.
    return {
      ...original,
      anchors: [current, { timeMs: second.timeMs, price: current.price }],
    }
  }
  if (isPosition && drag.part === "anchor-1") {
    // The far corner only widens or narrows the box.
    return { ...original, anchors: [first, { timeMs: current.timeMs, price: first.price }] }
  }
  if (original.kind === "brush" && original.points) {
    // A handle moves only its own end of the stroke.
    const points = [...original.points]
    if (drag.part === "anchor-0") {
      points[0] = current
    } else if (drag.part === "anchor-1") {
      points[points.length - 1] = current
    }
    const head = points[0]
    const tail = points[points.length - 1]
    return head && tail ? { ...original, points, anchors: [head, tail] } : original
  }
  const index = drag.part === "anchor-0" ? 0 : 1
  const anchors: [DrawingAnchor, DrawingAnchor] = index === 0 ? [current, second] : [first, current]
  return { ...original, anchors }
}

function onPointerMove(event: PointerEvent): void {
  const { x, y } = containerPixel(event)
  if (_pressStart && Math.hypot(x - _pressStart.x, y - _pressStart.y) > 10) {
    // Meaningful movement turns the hold into a drag: the menu
    // must not fire.
    cancelPress()
  }
  if (_eraseLast) {
    eraseAlong(_eraseLast.x, _eraseLast.y, x, y)
    _eraseLast = { x, y }
    return
  }
  if (_brushStroke && _brushLastPixel) {
    if (
      Math.hypot(x - _brushLastPixel.x, y - _brushLastPixel.y) >= BRUSH_MIN_STEP_PX &&
      _brushStroke.points.length < MAX_BRUSH_POINTS
    ) {
      const anchor = pixelToAnchor(x, y, true)
      if (anchor) {
        _brushStroke.points.push(anchor)
        _brushLastPixel = { x, y }
        refreshDrawingItems()
      }
    }
    return
  }
  if (_draft) {
    const anchor = pixelToAnchor(x, y)
    if (anchor) {
      _lastDraftAnchor = anchor
      _draft = { ..._draft, anchors: [_draft.anchors[0], anchor] }
      refreshDrawingItems()
    }
    return
  }
  if (_drag) {
    const anchor = pixelToAnchor(x, y, _drag.part === "body")
    if (!anchor) {
      return
    }
    const updated = draggedDrawing(anchor)
    if (updated) {
      _drag.moved = true
      _dragOverrides.set(_drag.id, updated)
      refreshDrawingItems()
    }
  }
}

function onPointerUp(event: PointerEvent): void {
  cancelPress()
  if (_eraseLast) {
    endErase()
    return
  }
  if (_brushStroke) {
    finishBrushStroke()
    return
  }
  if (_draft && !_draftAwaitingSecondClick) {
    const { x, y } = containerPixel(event)
    const start = _draftStartPixel
    const moved = start !== undefined && Math.hypot(x - start.x, y - start.y) > 3
    if (moved) {
      const anchor = pixelToAnchor(x, y)
      if (anchor) {
        completeDraft(anchor)
        return
      }
    }
    // A plain click: the draft stays open and the next click completes it.
    _draftAwaitingSecondClick = true
    return
  }
  if (_drag) {
    const updated = _dragOverrides.get(_drag.id)
    _dragOverrides.delete(_drag.id)
    const wasMoved = _drag.moved
    _drag = undefined
    applyInteractionLock()
    if (wasMoved && updated) {
      emit("drawingUpdate", updated)
    }
    refreshDrawingItems()
  }
}

function onPointerCancel(): void {
  cancelPress()
  endErase()
  if (_brushStroke) {
    cancelBrushStroke()
  }
  if (_drag) {
    _dragOverrides.delete(_drag.id)
    _drag = undefined
    applyInteractionLock()
    refreshDrawingItems()
  }
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.key === "Enter" && _draft && _draftAwaitingSecondClick && _lastDraftAnchor) {
    // Enter finishes the drawing where the preview currently ends,
    // the keyboard twin of the second click.
    event.preventDefault()
    completeDraft(_lastDraftAnchor)
    return
  }
  if (event.key === "Escape") {
    if (_brushStroke) {
      cancelBrushStroke()
    } else if (_draft) {
      cancelDraft()
    } else if (activeTool() === "eraser") {
      // Esc leaves eraser mode, the keyboard twin of switching tools.
      emit("drawingToolChange", "cursor")
    } else if (props.selectedDrawingId !== undefined) {
      emit("drawingSelect", undefined)
    }
    return
  }
  if (event.key === "Delete" || event.key === "Backspace") {
    const selected = (props.drawings ?? []).some(
      (drawing) => drawing.id === props.selectedDrawingId,
    )
    if (selected) {
      event.preventDefault()
      emit("drawingDeleteSelected")
    }
  }
}

function toBar(candle: Candle): {
  time: UTCTimestamp
  open: number
  high: number
  low: number
  close: number
  color?: string
  wickColor?: string
  borderColor?: string
} {
  const override = _barColors.get(Math.floor(candle.timeMs / 1000))
  return {
    time: Math.floor(candle.timeMs / 1000) as UTCTimestamp,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
    ...(override !== undefined
      ? { color: override, wickColor: override, borderColor: override }
      : {}),
  }
}

function applyCandles(candles: readonly Candle[]): void {
  if (!_series) {
    return
  }
  const first = candles[0]
  const added = candles.length - _appliedCount
  // A pure prepend (a backfilled page) keeps every previously applied
  // bar, shifted by the page size: the view stays on the bars the user
  // is reading instead of jumping to real time. Anything else — first
  // load, a symbol switch, a replay cut — keeps the existing
  // scroll-to-latest behaviour.
  const isPrepend =
    added > 0 && _appliedFirstTimeMs !== undefined && candles[added]?.timeMs === _appliedFirstTimeMs
  const range = isPrepend ? _chart?.timeScale().getVisibleLogicalRange() : undefined
  _series.setData(candles.map(toBar))
  const last = candles[candles.length - 1]
  _lastBarTimeMs = last ? last.timeMs : 0
  _appliedCount = candles.length
  _appliedFirstTimeMs = first?.timeMs
  if (isPrepend && range && _chart) {
    _chart.timeScale().setVisibleLogicalRange({ from: range.from + added, to: range.to + added })
  } else {
    _chart?.timeScale().scrollToRealTime()
  }
  syncAxisWidth()
  applyExtremeLines()
  updateCountdown()
}

function applyLive(candle: Candle | undefined): void {
  if (!_series || !candle) {
    return
  }
  // Lightweight Charts rejects an update older than the last bar.
  if (candle.timeMs < _lastBarTimeMs) {
    return
  }
  _series.update(toBar(candle))
  _lastBarTimeMs = candle.timeMs
  syncAxisWidth()
  applyExtremeLines()
  updateCountdown()
}

/** The bar still forming: the live candle when it is the newest, else
 * the last loaded bar. */
function currentBar(): Candle | undefined {
  const last = props.candles[props.candles.length - 1]
  const live = props.liveCandle
  if (live && (!last || live.timeMs >= last.timeMs)) {
    return live
  }
  return last
}

// The countdown is an HTML label parked on the price axis under the
// last-value label: the library draws the axis in canvas, so the
// label's vertical spot is re-derived from the last close on every
// tick and data update.
function updateCountdown(): void {
  const settings = props.scaleSettings
  const bar = currentBar()
  if (!settings?.countdown || !props.barDurationMs || !bar || !_series || !_chart) {
    _countdownText.value = ""
    return
  }
  const remaining = bar.timeMs + props.barDurationMs - Date.now()
  if (remaining <= 0) {
    _countdownText.value = ""
    return
  }
  const y = _series.priceToCoordinate(bar.close)
  if (y === null) {
    _countdownText.value = ""
    return
  }
  const paneHeight = _chart.panes()[0]?.getHeight() ?? 0
  _countdownTop.value = Math.max(0, Math.min(y + 12, Math.max(0, paneHeight - 16)))
  _countdownWidth.value = _chart.priceScale(activeScaleSide()).width()
  _countdownText.value = formatCountdown(remaining)
}

/** The series as the chart holds it: loaded bars with the live candle
 * merged in (it replaces its own bar or extends the series). */
function mergedSeriesData(): readonly Candle[] {
  const candles = props.candles
  const live = props.liveCandle
  const last = candles[candles.length - 1]
  if (!live || !last) {
    return candles
  }
  if (live.timeMs === last.timeMs) {
    return [...candles.slice(0, -1), live]
  }
  return live.timeMs > last.timeMs ? [...candles, live] : candles
}

function removeExtremeLines(): void {
  if (_series && _highLine) {
    _series.removePriceLine(_highLine)
  }
  if (_series && _lowLine) {
    _series.removePriceLine(_lowLine)
  }
  _highLine = undefined
  _lowLine = undefined
}

const EXTREME_LINE_WIDTH: LineWidth = 1

function applyExtremeLines(): void {
  if (!_series || !_chart) {
    return
  }
  const mode = props.scaleSettings?.highLow ?? "hidden"
  if (mode === "hidden") {
    removeExtremeLines()
    return
  }
  const range = _chart.timeScale().getVisibleLogicalRange()
  const extremes = range ? visibleExtremes(mergedSeriesData(), range.from, range.to) : undefined
  if (!extremes) {
    removeExtremeLines()
    return
  }
  const options = {
    color: CHART_THEME.text,
    lineWidth: EXTREME_LINE_WIDTH,
    lineStyle: LineStyle.Dashed,
    lineVisible: true,
    axisLabelVisible: mode === "value-line",
    title: "",
  }
  if (_highLine) {
    _highLine.applyOptions({ ...options, price: extremes.high })
  } else {
    _highLine = _series.createPriceLine({ ...options, price: extremes.high })
  }
  if (_lowLine) {
    _lowLine.applyOptions({ ...options, price: extremes.low })
  } else {
    _lowLine = _series.createPriceLine({ ...options, price: extremes.low })
  }
}

function syncMarkerLabels(): void {
  _markerLabelStore.items = [..._plotMarkerLabels, ..._tradeMarkers]
  _markerLabelPrimitive?.requestRedraw()
}

function applyPlots(): void {
  if (!_manager) {
    return
  }
  const result = _manager.setSeries(
    props.plotSeries ?? [],
    props.plotCandles ?? [],
    props.plotScaleAssignments,
    props.plotCandlesBySeries,
  )
  _barColors = result.barColors
  _plotMarkerLabels = result.markerLabels
  syncMarkerLabels()
  // Barcolor overrides live inside the candle data: re-apply it.
  applyCandles(props.candles)
  applyLive(props.liveCandle)
  // Series the manager just created start on their assigned scales;
  // the pane's configured scale side claims the price-scale ones.
  applyScaleSettings()
}

function applyGraphics(): void {
  _graphicsStore.items = props.graphicsItems ?? []
  _graphicsStore.barTimesSec = props.graphicsBarTimes ?? []
  _bottomPrimitive?.requestRedraw()
  _topPrimitive?.requestRedraw()
}

function applyTradeMarkers(): void {
  if (!_series) {
    return
  }
  const markers = props.tradeMarkers ?? []
  // A marker anchors to its own bar's extreme and floats a fixed
  // screen gap outside it on its trade's side: the bar anchor keeps
  // the glyph tied to its fill's bar, where the smoothed-close
  // anchor it replaced drifted away from the bar on fast moves.
  // Glyph and tag travel as one item: the graphics primitive places
  // the unit, stacking neighbours outward instead of scattering them.
  const focused = props.focusedTrade
  _tradeMarkers = markers.map((marker): GraphicsItem => {
    return {
      kind: "tradeMarker",
      time: Math.floor(marker.timeMs / 1000),
      price: marker.anchorPrice,
      placement: marker.placement,
      shape: marker.shape,
      color: marker.color,
      text: marker.text,
      textColor: readableTextOn(marker.color),
      sizePx: pineTextSizePx("normal"),
      ...(focused !== undefined &&
      (marker.timeMs === focused.entryTimeMs || marker.timeMs === focused.exitTimeMs)
        ? { priority: true }
        : {}),
    }
  })
  syncMarkerLabels()
}

function applyDebugMarker(): void {
  if (!_series || !_chart) {
    return
  }
  if (_debugMarkersPlugin) {
    _debugMarkersPlugin.detach()
    _debugMarkersPlugin = undefined
  }
  if (props.debugBarTimeMs === undefined) {
    _chart.clearCrosshairPosition()
    return
  }
  const timeSec = Math.floor(props.debugBarTimeMs / 1000) as UTCTimestamp
  _debugMarkersPlugin = createSeriesMarkers(_series, [
    {
      time: timeSec,
      position: "inBar",
      shape: "circle",
      color: DEBUG_ACCENT,
      text: i18n.global.t("chart.pane.debugHalt"),
    },
  ])
  const candle = props.candles.find((entry) => entry.timeMs === props.debugBarTimeMs)
  if (candle) {
    _chart.setCrosshairPosition(candle.close, timeSec, _series)
  }
}

function activeScaleSide(): "right" | "left" {
  return props.scaleSettings?.side ?? "right"
}

// The painted height of the widget's time-axis strip (its table's
// last row). Read from the DOM rather than assumed, because the
// strip's height follows the rendering device's font metrics.
function measureAxisHeight(): void {
  const table = container.value?.querySelector("table")
  const lastRow = table?.rows[table.rows.length - 1]
  const height = lastRow?.clientHeight ?? 0
  if (height > 0 && height !== _axisHeightPx.value) {
    _axisHeightPx.value = height
  }
}

// Bring the widget's painted size back to the container's size. The
// library applies a resize on its next draw pass, and a busy main
// thread -- a Pine run finishing, the tester panel mounting, a pane
// stack reflow, all in the same seconds -- can postpone that pass
// long past the layout change itself; until it lands, the painted
// chart (and its bottom edge) sits at the old size inside the new
// container, which is the state the watermark was reported floating
// in. So a size change is re-asserted frame by frame until the
// painted widget matches, and the one-second countdown tick calls
// this as a backstop for any resize pass that never arrived.
function syncChartSize(): void {
  if (!_chart || !container.value) {
    return
  }
  // In fill and grow mode the layout owns the height; a hidden
  // (v-show) pane reports 0 and must not collapse the chart.
  const layoutSized = props.fillHeight || props.growHeight
  const width = container.value.clientWidth
  const height = layoutSized ? container.value.clientHeight : props.height
  if (width <= 0 || height <= 0) {
    return
  }
  if (width !== _appliedWidth || height !== _appliedHeight) {
    _appliedWidth = width
    _appliedHeight = height
    _chart.resize(width, height)
    refreshDrawingItems()
    syncAxisWidth()
  }
  scheduleSizeVerification()
}

function scheduleSizeVerification(): void {
  if (_sizeSyncFrame !== undefined) {
    return
  }
  let frames = 0
  const verify = () => {
    _sizeSyncFrame = undefined
    if (!_chart || !container.value) {
      return
    }
    const widget = container.value.firstElementChild as HTMLElement | null
    const settled =
      !widget ||
      (widget.clientWidth === container.value.clientWidth &&
        widget.clientHeight === container.value.clientHeight)
    if (settled) {
      measureAxisHeight()
      return
    }
    _chart.resize(_appliedWidth, _appliedHeight)
    frames += 1
    if (frames < 12) {
      _sizeSyncFrame = requestAnimationFrame(verify)
    } else {
      measureAxisHeight()
    }
  }
  _sizeSyncFrame = requestAnimationFrame(verify)
}

// The OHLC legend overlays the chart from outside this component but
// must stop at the plot edge, so the parent needs the price axis width
// whenever it changes (it grows and shrinks with the price magnitude).
function syncAxisWidth(): void {
  if (!_chart) {
    return
  }
  const width = _chart.priceScale(activeScaleSide()).width()
  if (width !== _lastAxisWidth) {
    _lastAxisWidth = width
    emit("axisWidth", width)
  }
  // The live dot parks inside the plot's bottom-right corner: one
  // axis width plus a gap from the right edge keeps it clear of the
  // last-value chip and the countdown (both live on the axis strip),
  // and the strip below the plot -- the container's remainder under
  // the pane height -- plus a gap keeps it off the time axis.
  const paneHeight = _chart.panes()[0]?.getHeight() ?? 0
  const containerHeight = container.value?.clientHeight ?? 0
  if (paneHeight > 0 && containerHeight > paneHeight) {
    _liveDotRight.value = width + 8
    _liveDotBottom.value = containerHeight - paneHeight + 6
  }
}

const PRICE_SCALE_MODES = {
  regular: PriceScaleMode.Normal,
  percentage: PriceScaleMode.Percentage,
  indexed: PriceScaleMode.IndexedTo100,
  logarithmic: PriceScaleMode.Logarithmic,
} as const

function formatAxisTime(
  timeSec: number,
  timeZone: "utc" | "local",
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(intlLocale(), {
    timeZone: timeZone === "utc" ? "UTC" : undefined,
    ...options,
  }).format(new Date(timeSec * 1000))
}

function tickMarkFormatterFor(settings: ScaleSettings): TickMarkFormatter {
  return (time, tickMarkType) => {
    const sec = time as number
    const date = new Date(sec * 1000)
    switch (tickMarkType) {
      case TickMarkType.Year:
        return formatAxisTime(sec, settings.timeZone, { year: "numeric" })
      case TickMarkType.Month:
        return formatAxisTime(sec, settings.timeZone, { month: "short", year: "numeric" })
      case TickMarkType.DayOfMonth:
        return formatDayTick(date, settings.dateFormat, settings.weekday, settings.timeZone)
      case TickMarkType.TimeWithSeconds:
        return formatTimeLabel(date, settings.timeFormat, true, settings.timeZone)
      default:
        return formatTimeLabel(date, settings.timeFormat, false, settings.timeZone)
    }
  }
}

function crosshairTimeFormatterFor(settings: ScaleSettings): TimeFormatterFn<Time> {
  return (time) => {
    const date = new Date((time as number) * 1000)
    const day = formatFullDate(date, settings.dateFormat, false, settings.timeZone)
    const clock = formatTimeLabel(date, settings.timeFormat, false, settings.timeZone)
    return `${day} ${clock}`
  }
}

function applyScaleSettings(): void {
  if (!_chart) {
    return
  }
  const settings = props.scaleSettings
  if (!settings) {
    return
  }
  // Only the pane's own price series is re-homed here: the plot
  // series carry scale assignments of their own (a foreign-magnitude
  // plot excluded from the price autoscale, a study's declared
  // scale), and the manager moves just its price-scale series.
  if (_series) {
    _series.applyOptions({ priceScaleId: settings.side })
  }
  _manager?.setPriceSide(settings.side)
  _chart.applyOptions({
    leftPriceScale: { visible: settings.side === "left" },
    rightPriceScale: { visible: settings.side === "right" },
  })
  const scale = _chart.priceScale(settings.side)
  scale.applyOptions({
    mode: PRICE_SCALE_MODES[settings.mode],
    invertScale: settings.inverted,
    autoScale: settings.auto,
  })
  if (_series) {
    _series.applyOptions(lastValueVisibility(settings.lastValue))
  }
  // Both zones get an explicit formatter (matching the library's
  // default label shapes) so switching back to UTC is deterministic
  // instead of depending on option-reset semantics.
  _chart.applyOptions({
    timeScale: { tickMarkFormatter: tickMarkFormatterFor(settings) },
    localization: { timeFormatter: crosshairTimeFormatterFor(settings) },
  })
  syncAxisWidth()
  refreshDrawingItems()
  applyExtremeLines()
  updateCountdown()
}

function resetView(): void {
  _chart?.timeScale().fitContent()
}

function goToLatest(): void {
  _chart?.timeScale().scrollToRealTime()
}

function applyRange(range: VisibleTimeRange | null): void {
  if (_chart && range) {
    applyVisibleTimeRange(_chart.timeScale(), range)
  }
}

// The library renders the screenshot itself (axes included) at the
// chart's own pixel ratio; the pane composites these per-chart
// canvases into the exported image.
function screenshotCanvas(): HTMLCanvasElement | null {
  return _chart ? _chart.takeScreenshot() : null
}

defineExpose({ applyRange, resetView, goToLatest, screenshotCanvas })

onMounted(() => {
  if (!container.value) {
    return
  }
  _chart = createChart(container.value, {
    width: container.value.clientWidth,
    // In fill and grow mode the flex column has already sized the
    // container by mount time; the fixed height is only the
    // pre-layout fallback.
    height:
      props.fillHeight || props.growHeight
        ? container.value.clientHeight || props.height
        : props.height,
    layout: {
      background: { color: CHART_THEME.background },
      textColor: CHART_THEME.text,
      fontFamily: CHART_FONT_FAMILY,
      fontSize: CHART_FONT_SIZE_PX,
      attributionLogo: false,
    },
    grid: {
      vertLines: { color: CHART_THEME.grid },
      horzLines: { color: CHART_THEME.grid },
    },
    crosshair: {
      vertLine: { color: CHART_THEME.crosshair, labelBackgroundColor: CHART_THEME.crosshair },
      horzLine: { color: CHART_THEME.crosshair, labelBackgroundColor: CHART_THEME.crosshair },
    },
    timeScale: { timeVisible: true, secondsVisible: false },
  })
  _appliedWidth = container.value.clientWidth
  _appliedHeight =
    props.fillHeight || props.growHeight
      ? container.value.clientHeight || props.height
      : props.height
  _series = _chart.addSeries(CandlestickSeries, {
    upColor: CHART_THEME.up,
    downColor: CHART_THEME.down,
    wickUpColor: CHART_THEME.up,
    wickDownColor: CHART_THEME.down,
    borderVisible: false,
  })
  _manager = new PlotSeriesManager(_chart, () => _series)
  _bottomPrimitive = new ScriptGraphicsPrimitive(_graphicsStore, "bottom")
  _topPrimitive = new ScriptGraphicsPrimitive(_graphicsStore, "top")
  _markerLabelPrimitive = new ScriptGraphicsPrimitive(_markerLabelStore, "top")
  _series.attachPrimitive(_bottomPrimitive)
  _series.attachPrimitive(_topPrimitive)
  _series.attachPrimitive(_markerLabelPrimitive)
  _drawingPrimitive = new ManualDrawingsPrimitive(_drawingStore)
  _series.attachPrimitive(_drawingPrimitive)
  _chart.subscribeCrosshairMove((param) => {
    if (!_series) {
      emit("crosshair", undefined)
      return
    }
    const data = param.seriesData.get(_series)
    if (!data || !("open" in data)) {
      emit("crosshair", undefined)
      return
    }
    emit("crosshair", {
      timeMs: (data.time as number) * 1000,
      open: data.open,
      high: data.high,
      low: data.low,
      close: data.close,
    })
  })
  _chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
    // The pane stack syncs in time, not bar indices: a sub-pane's
    // series is a run snapshot whose index base backfill has already
    // shifted away from this chart's (see pane-range.ts).
    emit("rangeChange", _chart ? readVisibleTimeRange(_chart.timeScale()) : null)
    refreshDrawingItems()
    applyExtremeLines()
  })
  applyCandles(props.candles)
  applyLive(props.liveCandle)
  applyPlots()
  applyGraphics()
  applyTradeMarkers()
  applyDebugMarker()
  refreshDrawingItems()
  applyInteractionLock()
  applyScaleSettings()
  _countdownTimer = setInterval(() => {
    updateCountdown()
    syncChartSize()
  }, 1000)
  _resizeObserver = new ResizeObserver(() => {
    if (_chart) {
      syncChartSize()
      refreshDrawingItems()
      syncAxisWidth()
    }
  })
  _resizeObserver.observe(container.value)
})

watch(
  () => props.candles,
  (candles) => {
    applyCandles(candles)
    refreshDrawingItems()
  },
)

watch(
  () => [props.drawings, props.selectedDrawingId],
  () => {
    refreshDrawingItems()
  },
  { deep: false },
)

watch(
  () => props.drawingTool,
  () => {
    if (activeTool() === "cursor" && _draft) {
      cancelDraft()
    }
    if (activeTool() !== "brush" && _brushStroke) {
      cancelBrushStroke()
    }
    endErase()
    applyInteractionLock()
  },
)

watch(
  () => props.liveCandle,
  (candle) => {
    applyLive(candle)
  },
)

watch(() => props.scaleSettings, applyScaleSettings, { deep: true })

watch(
  () => [
    props.plotSeries,
    props.plotCandles,
    props.plotScaleAssignments,
    props.plotCandlesBySeries,
  ],
  applyPlots,
  {
    deep: false,
  },
)
watch(() => [props.graphicsItems, props.graphicsBarTimes], applyGraphics, { deep: false })
watch(() => [props.tradeMarkers, props.focusedTrade], applyTradeMarkers, { deep: false })
watch(() => props.debugBarTimeMs, applyDebugMarker, { deep: false })

onUnmounted(() => {
  cancelPress()
  if (_countdownTimer) {
    clearInterval(_countdownTimer)
    _countdownTimer = undefined
  }
  if (_sizeSyncFrame !== undefined) {
    cancelAnimationFrame(_sizeSyncFrame)
    _sizeSyncFrame = undefined
  }
  _resizeObserver?.disconnect()
  _debugMarkersPlugin?.detach()
  _manager?.dispose()
  _chart?.remove()
  _chart = undefined
  _series = undefined
  _manager = undefined
})
</script>

<template>
  <div
    class="candle-chart-wrap"
    :style="{
      height: props.fillHeight ? 'auto' : `${props.height}px`,
      flex: props.fillHeight ? '1 1 auto' : props.growHeight ? '1 0 auto' : undefined,
      minHeight: props.fillHeight ? '0' : undefined,
      cursor: chartCursor(),
    }"
  >
    <div
      ref="container"
      class="candle-chart"
      data-testid="candle-chart"
      tabindex="0"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
      @contextmenu="onContextMenu"
      @dblclick="onDoubleClick"
      @keydown="onKeyDown"
    />
    <div
      v-if="props.watermark"
      class="chart-watermark"
      data-testid="chart-watermark"
      aria-hidden="true"
      :style="{ right: `${_watermarkInsets.rightPx}px`, bottom: `${_watermarkInsets.bottomPx}px` }"
    >
      <img class="chart-watermark-mark" :src="brandMarkUrl" alt="" />
      <span class="chart-watermark-word">DaChart</span>
    </div>
    <span
      v-if="_countdownText"
      class="countdown-label"
      data-testid="bar-countdown"
      :style="{
        top: `${_countdownTop}px`,
        width: `${_countdownWidth}px`,
        ...(props.scaleSettings?.side === 'left' ? { left: '0' } : { right: '0' }),
      }"
      aria-hidden="true"
    >
      {{ _countdownText }}
    </span>
    <span
      v-if="props.liveStatus"
      class="live-status"
      data-testid="live-status"
      role="status"
      :title="props.liveStatus.title"
      :aria-label="props.liveStatus.ariaLabel"
      :style="{ right: `${_liveDotRight}px`, bottom: `${_liveDotBottom}px` }"
    >
      <span
        class="inline-block h-1.5 w-1.5 rounded-full"
        :class="props.liveStatus.active ? 'bg-long' : 'bg-muted'"
      />
      <span class="sr-only">{{ props.liveStatus.title }}</span>
    </span>
  </div>
</template>

<style scoped>
.candle-chart-wrap {
  position: relative;
  width: 100%;
  flex: none;
  overflow: hidden;
}

.candle-chart {
  width: 100%;
  height: 100%;
  overflow: hidden;
  /* Pointer gestures on the chart belong to the chart (pan, axis
     scaling, drawing drags), never to page scrolling. */
  touch-action: none;
}

/* The brand engraved in the plot's bottom-right corner: greyscaled
   and quiet against the background, so it reads as etched into the
   pane rather than printed on it. Its insets come from
   watermark-insets (the bottom one from the painted axis strip's
   measured height), so no data pass can shift it; it takes no
   pointer events. */
.chart-watermark {
  position: absolute;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--text-caption);
  color: var(--color-muted);
  opacity: 0.55;
  pointer-events: none;
  user-select: none;
}

.chart-watermark-mark {
  display: block;
  width: auto;
  height: 16px;
  filter: grayscale(1);
}

.chart-watermark-word {
  font-weight: 600;
  letter-spacing: var(--tracking-label);
  line-height: 1;
}

/* The countdown sits on the axis strip under the last-value label;
   pointer events pass through so axis scaling keeps the strip. */
.countdown-label {
  position: absolute;
  z-index: 5;
  padding: 0 2px;
  border-radius: 2px;
  background: color-mix(in srgb, var(--color-surface) 88%, transparent);
  color: var(--color-muted);
  font-size: var(--text-caption);
  line-height: 16px;
  text-align: center;
  pointer-events: none;
}

/* The stream dot reports; it never intercepts: chart gestures pass
   through it, and its meaning rides the title and the status role. */
.live-status {
  position: absolute;
  z-index: 5;
  display: flex;
  padding: 4px;
  pointer-events: none;
}
</style>
