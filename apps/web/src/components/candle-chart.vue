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
  type TickMarkFormatter,
  type Time,
  type TimeFormatterFn,
  type UTCTimestamp,
} from 'lightweight-charts'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

import type { Candle } from '@dachart/shared/candle.interface.js'
import type { Drawing } from '@dachart/shared/drawing.js'
import { type PineCandle } from '@dachart/shared/pine-candle.interface.js'
import { type PineSeriesView } from '@dachart/shared/pine-series-view.interface.js'
import brandMarkUrl from '../assets/dachart-mark.svg'
import {
  applyCandleSeriesTheme,
  applyChartTheme,
  CHART_FONT_FAMILY,
  CHART_FONT_SIZE_PX,
  chartThemeFor,
} from '../utils/chart/chart-theme'
import {
  formatCountdown,
  formatDayTick,
  formatFullDate,
  formatTimeLabel,
  lastValueVisibility,
  visibleExtremes,
} from '../utils/chart/chart-scale'
import { type ResolvedScaleSettings } from '../utils/chart/resolved-scale-settings.interface.js'
import { createDrawingInteraction } from '../drawings/create-drawing-interaction'
import { i18n, intlLocale } from '../i18n'
import { PlotSeriesManager } from '../pine/plot-series-manager.js'
import { readableTextOn } from '../pine/label-contrast'
import { applyVisibleTimeRange, readVisibleTimeRange } from '../pine/pane-range'
import { type VisibleTimeRange } from '../pine/visible-time-range.interface.js'
import { pineTextSizePx, type GraphicsItem } from '../pine/script-graphics'
import { type GraphicsStore } from '../pine/graphics-store.interface.js'
import { ScriptGraphicsPrimitive } from '../pine/script-graphics-primitive'
import type { SeriesScaleAssignment } from '../pine/series-scale-assignment.interface'
import { type TradeMarker } from '../pine/trade-marker.interface.js'
import { WATERMARK_TIME_AXIS_PX, watermarkInsets } from '../pine/watermark-insets-helpers'
import type { DrawingTool } from '../stores/drawing-store'
import { useSettingsStore } from '../stores/settings-store'
import { useTimePlacementStore } from '../stores/time-placement-store'

export type { TradeMarker } from '../pine/trade-marker.interface'
export type { HoverBar } from './hover-bar.interface'
export type { AxisMenuRequest } from './axis-menu-request.interface'
import type { AxisMenuRequest } from './axis-menu-request.interface.js'
import type { HoverBar } from './hover-bar.interface.js'

/** Resolved axis settings for one pane (defaults applied by the parent). */
export type ScaleSettings = ResolvedScaleSettings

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
   * The DaChart watermark engraved in the plot's bottom-left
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
  /**
   * A bar replay is running: the series ends at the replay cutoff,
   * so the bar countdown — which counts down the live forming bar —
   * has no present bar to belong to and stays hidden. Parked on the
   * price axis under the last-value label, it otherwise lands on top
   * of the axis tick labels for a bar the replay may not even have
   * reached; the replay bar's readout already names the current
   * replay bar's time.
   */
  replayActive?: boolean | undefined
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
const settings = useSettingsStore()
let _chart: IChartApi | undefined
let _series: ISeriesApi<'Candlestick'> | undefined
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
let _appliedCandles: readonly Candle[] | undefined
let _lastAxisWidth = -1
let _manager: PlotSeriesManager | undefined
let _debugMarkersPlugin: ISeriesMarkersPluginApi<Time> | undefined
let _highLine: IPriceLine | undefined
let _lowLine: IPriceLine | undefined
let _countdownTimer: ReturnType<typeof setInterval> | undefined

const _countdownText = ref('')
const _countdownTop = ref(0)
const _countdownWidth = ref(0)
// The watermark's left inset is a fixed number (see
// watermark-insets): it depends only on pane-level state -- the
// price scale's side -- never on the chart's live geometry, so ticks
// and resizes cannot move the mark sideways. Its bottom inset is
// built from the time-axis strip's measured height, because that
// height is set by the axis font metrics of the device rendering the
// chart: a constant measured on one machine parks the mark off the
// plot's bottom edge on another. The measurement is refreshed
// whenever the chart's size settles (see syncChartSize), never per
// tick.
const _axisHeightPx = ref(WATERMARK_TIME_AXIS_PX)
const _watermarkInsets = computed(() => watermarkInsets(activeScaleSide(), _axisHeightPx.value))

const DEBUG_ACCENT = '#9a8ac6'
let _barColors: ReadonlyMap<number, string> = new Map()
const _graphicsStore: GraphicsStore = { items: [], barTimesSec: [] }
let _bottomPrimitive: ScriptGraphicsPrimitive | undefined
let _topPrimitive: ScriptGraphicsPrimitive | undefined
const _markerLabelStore: GraphicsStore = { items: [], barTimesSec: [] }
let _markerLabelPrimitive: ScriptGraphicsPrimitive | undefined
let _plotMarkerLabels: readonly GraphicsItem[] = []
let _tradeMarkers: readonly GraphicsItem[] = []

// The drawing gestures live in their own state machine; this
// component only lends it the chart, the series and the props, and
// forwards the edits it finishes through the drawing emits.
const _drawings = createDrawingInteraction({
  chart: () => _chart,
  series: () => _series,
  container: () => container.value,
  candles: () => props.candles,
  tool: () => props.drawingTool ?? 'cursor',
  magnet: () => props.magnet ?? false,
  drawings: () => props.drawings ?? [],
  selectedId: () => props.selectedDrawingId,
  paneIndex: () => props.paneIndex ?? 0,
  emitAdd: (drawing) => emit('drawingAdd', drawing),
  emitUpdate: (drawing) => emit('drawingUpdate', drawing),
  emitSelect: (id) => emit('drawingSelect', id),
  emitDeleteSelected: () => emit('drawingDeleteSelected'),
  emitRemove: (id) => emit('drawingRemove', id),
  emitEraseStart: () => emit('drawingEraseStart'),
  emitEraseEnd: () => emit('drawingEraseEnd'),
  emitToolChange: (tool) => emit('drawingToolChange', tool),
})

function chartCursor(): string {
  return props.pickMode ? 'crosshair' : _drawings.cursor()
}

function containerPixel(event: PointerEvent): { x: number; y: number } {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

let _pressTimer: ReturnType<typeof setTimeout> | undefined
let _pressStart: { x: number; y: number } | undefined
let _pressKind: 'price' | 'time' | undefined

/** Which axis strip a container point falls on, if any. */
function axisZoneAt(x: number, y: number): 'price' | 'time' | undefined {
  if (!container.value || !_chart) {
    return undefined
  }
  const axisWidth = _chart.priceScale(activeScaleSide()).width()
  if (
    activeScaleSide() === 'right' ? x >= container.value.clientWidth - axisWidth : x <= axisWidth
  ) {
    return 'price'
  }
  const paneHeight = _chart.panes()[0]?.getHeight() ?? container.value.clientHeight
  if (y >= paneHeight) {
    return 'time'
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
  emit('axisMenu', { kind: zone, x: event.clientX, y: event.clientY })
}

function onDoubleClick(event: MouseEvent): void {
  _drawings.onDoubleClick(event)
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
        emit('axisMenu', { kind: _pressKind, x: rect.left + x, y: rect.top + y })
      }
      cancelPress()
    }, 500)
    return
  }
  if (props.pickMode) {
    // The pick is the whole gesture: it resolves to the nearest bar
    // and leaves every drawing and the selection untouched.
    const seconds = _drawings.timeAtX(x)
    if (seconds !== undefined) {
      emit('barPick', _drawings.snapTimeToCandle(seconds * 1000))
    }
    return
  }
  _drawings.onPointerDown(event)
}

function onPointerMove(event: PointerEvent): void {
  const { x, y } = containerPixel(event)
  if (_pressStart && Math.hypot(x - _pressStart.x, y - _pressStart.y) > 10) {
    // Meaningful movement turns the hold into a drag: the menu
    // must not fire.
    cancelPress()
  }
  _drawings.onPointerMove(event)
}

function onPointerUp(event: PointerEvent): void {
  cancelPress()
  _drawings.onPointerUp(event)
}

function onPointerCancel(): void {
  cancelPress()
  _drawings.onPointerCancel()
}

function onKeyDown(event: KeyboardEvent): void {
  _drawings.onKeyDown(event)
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
  // A re-apply of the array already on the chart is not new data:
  // applyPlots re-applies the candles so barcolor overrides land in
  // the data, and that runs on every plot change — a study toggled
  // visible or hidden included. The view keeps the window the user
  // is reading, like the prepend case, instead of scrolling to real
  // time and dragging the price scale with it.
  const isReapply = candles === _appliedCandles
  const range = isPrepend || isReapply ? _chart?.timeScale().getVisibleLogicalRange() : undefined
  _series.setData(candles.map(toBar))
  const last = candles[candles.length - 1]
  _lastBarTimeMs = last ? last.timeMs : 0
  _appliedCount = candles.length
  _appliedFirstTimeMs = first?.timeMs
  _appliedCandles = candles
  if (isPrepend && range && _chart) {
    _chart.timeScale().setVisibleLogicalRange({ from: range.from + added, to: range.to + added })
  } else if (isReapply && range && _chart) {
    _chart.timeScale().setVisibleLogicalRange(range)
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
  if (
    !settings?.countdown ||
    !props.barDurationMs ||
    !bar ||
    !_series ||
    !_chart ||
    props.replayActive
  ) {
    _countdownText.value = ''
    return
  }
  const remaining = bar.timeMs + props.barDurationMs - Date.now()
  if (remaining <= 0) {
    _countdownText.value = ''
    return
  }
  const y = _series.priceToCoordinate(bar.close)
  if (y === null) {
    _countdownText.value = ''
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
  const mode = props.scaleSettings?.highLow ?? 'hidden'
  if (mode === 'hidden') {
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
    color: chartThemeFor(settings.appTheme).text,
    lineWidth: EXTREME_LINE_WIDTH,
    lineStyle: LineStyle.Dashed,
    lineVisible: true,
    axisLabelVisible: mode === 'value-line',
    title: '',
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
      kind: 'tradeMarker',
      time: Math.floor(marker.timeMs / 1000),
      price: marker.anchorPrice,
      placement: marker.placement,
      shape: marker.shape,
      color: marker.color,
      text: marker.text,
      textColor: readableTextOn(marker.color),
      sizePx: pineTextSizePx('normal'),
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
      position: 'inBar',
      shape: 'circle',
      color: DEBUG_ACCENT,
      text: i18n.global.t('chart.pane.debugHalt'),
    },
  ])
  const candle = props.candles.find((entry) => entry.timeMs === props.debugBarTimeMs)
  if (candle) {
    _chart.setCrosshairPosition(candle.close, timeSec, _series)
  }
}

function activeScaleSide(): 'right' | 'left' {
  return props.scaleSettings?.side ?? 'right'
}

// The painted height of the widget's time-axis strip (its table's
// last row). Read from the DOM rather than assumed, because the
// strip's height follows the rendering device's font metrics.
function measureAxisHeight(): void {
  const table = container.value?.querySelector('table')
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
    _drawings.refreshItems()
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
    emit('axisWidth', width)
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
  timeZone: 'utc' | 'local',
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(intlLocale(), {
    timeZone: timeZone === 'utc' ? 'UTC' : undefined,
    ...options,
  }).format(new Date(timeSec * 1000))
}

function tickMarkFormatterFor(settings: ScaleSettings): TickMarkFormatter {
  return (time, tickMarkType) => {
    const sec = time as number
    const date = new Date(sec * 1000)
    switch (tickMarkType) {
      case TickMarkType.Year:
        return formatAxisTime(sec, settings.timeZone, { year: 'numeric' })
      case TickMarkType.Month:
        return formatAxisTime(sec, settings.timeZone, { month: 'short', year: 'numeric' })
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
    leftPriceScale: { visible: settings.side === 'left' },
    rightPriceScale: { visible: settings.side === 'right' },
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
  _drawings.refreshItems()
  applyExtremeLines()
  updateCountdown()
}

function resetView(): void {
  _chart?.timeScale().fitContent()
}

function goToLatest(): void {
  _chart?.timeScale().scrollToRealTime()
}

/** The window the chart currently shows, or null before it has one. */
function currentRange(): VisibleTimeRange | null {
  return _chart ? readVisibleTimeRange(_chart.timeScale()) : null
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

defineExpose({ applyRange, currentRange, resetView, goToLatest, screenshotCanvas })

onMounted(() => {
  if (!container.value) {
    return
  }
  const chartTheme = chartThemeFor(settings.appTheme)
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
      background: { color: chartTheme.background },
      textColor: chartTheme.text,
      fontFamily: CHART_FONT_FAMILY,
      fontSize: CHART_FONT_SIZE_PX,
      attributionLogo: false,
    },
    grid: {
      vertLines: { color: chartTheme.grid },
      horzLines: { color: chartTheme.grid },
    },
    crosshair: {
      vertLine: { color: chartTheme.crosshair, labelBackgroundColor: chartTheme.crosshair },
      horzLine: { color: chartTheme.crosshair, labelBackgroundColor: chartTheme.crosshair },
    },
    timeScale: { timeVisible: true, secondsVisible: false },
  })
  _appliedWidth = container.value.clientWidth
  _appliedHeight =
    props.fillHeight || props.growHeight
      ? container.value.clientHeight || props.height
      : props.height
  _series = _chart.addSeries(CandlestickSeries, {
    upColor: chartTheme.up,
    downColor: chartTheme.down,
    wickUpColor: chartTheme.up,
    wickDownColor: chartTheme.down,
    borderVisible: false,
  })
  _manager = new PlotSeriesManager(_chart, () => _series)
  _bottomPrimitive = new ScriptGraphicsPrimitive(_graphicsStore, 'bottom')
  _topPrimitive = new ScriptGraphicsPrimitive(_graphicsStore, 'top')
  _markerLabelPrimitive = new ScriptGraphicsPrimitive(_markerLabelStore, 'top')
  _series.attachPrimitive(_bottomPrimitive)
  _series.attachPrimitive(_topPrimitive)
  _series.attachPrimitive(_markerLabelPrimitive)
  _series.attachPrimitive(_drawings.primitive)
  _chart.subscribeClick((param) => {
    // A click while a time placement is armed belongs to the
    // placement (input.time click-to-place), not to the drawings:
    // the clicked bar's open time is the value the input asked for.
    if (param.time === undefined) {
      return
    }
    useTimePlacementStore().resolveWith((param.time as number) * 1000)
  })
  _chart.subscribeCrosshairMove((param) => {
    if (!_series) {
      emit('crosshair', undefined)
      return
    }
    const data = param.seriesData.get(_series)
    if (!data || !('open' in data)) {
      emit('crosshair', undefined)
      return
    }
    emit('crosshair', {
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
    emit('rangeChange', _chart ? readVisibleTimeRange(_chart.timeScale()) : null)
    _drawings.refreshItems()
    applyExtremeLines()
  })
  applyCandles(props.candles)
  applyLive(props.liveCandle)
  applyPlots()
  applyGraphics()
  applyTradeMarkers()
  applyDebugMarker()
  _drawings.refreshItems()
  _drawings.applyInteractionLock()
  applyScaleSettings()
  _countdownTimer = setInterval(() => {
    updateCountdown()
    syncChartSize()
  }, 1000)
  _resizeObserver = new ResizeObserver(() => {
    if (_chart) {
      syncChartSize()
      _drawings.refreshItems()
      syncAxisWidth()
    }
  })
  _resizeObserver.observe(container.value)
})

watch(
  () => props.candles,
  (candles) => {
    applyCandles(candles)
    _drawings.refreshItems()
  },
)

watch(
  () => [props.drawings, props.selectedDrawingId],
  () => {
    _drawings.refreshItems()
  },
  { deep: false },
)

watch(
  () => props.drawingTool,
  () => {
    _drawings.onToolChanged()
  },
)

watch(
  () => props.liveCandle,
  (candle) => {
    applyLive(candle)
  },
)

// Entering or leaving a replay shows or clears the countdown at
// once, not on the next one-second tick.
watch(() => props.replayActive, updateCountdown)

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

// The chart widget is an external system the theme state syncs into:
// a switch repaints the live chart (chrome, candles, extreme lines)
// in place instead of remounting it and losing the user's window.
watch(
  () => settings.appTheme,
  (theme) => {
    if (!_chart) {
      return
    }
    const chartTheme = chartThemeFor(theme)
    applyChartTheme(_chart, chartTheme)
    if (_series) {
      applyCandleSeriesTheme(_series, chartTheme)
    }
    applyExtremeLines()
  },
)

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
      :style="{ left: `${_watermarkInsets.leftPx}px`, bottom: `${_watermarkInsets.bottomPx}px` }"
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

/* The brand engraved in the plot's bottom-left corner: greyscaled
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
  opacity: 0.4;
  pointer-events: none;
  user-select: none;
}

.chart-watermark-mark {
  display: block;
  width: auto;
  height: 12px;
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
</style>
