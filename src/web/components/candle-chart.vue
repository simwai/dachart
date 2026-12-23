<script setup lang="ts">
// One candlestick panel on Lightweight Charts v5. The chart is imperative
// and owns its DOM subtree inside the container div; Vue owns everything
// around it (the pattern proven by the Phase 0 drawing spike).
//
// Phase 3 adds the Pine layer: the active script's main-pane plot series
// (via PlotSeriesManager), its drawings/fills/bgcolor bands (via the
// graphics primitives), `barcolor` overrides merged into the candle data,
// and strategy trade markers. All of it is props in, nothing out except
// the crosshair feed and the visible-range feed (for sub-pane sync).
//
// Phase 5 adds the manual drawing layer: the pane's drawings render via
// one ManualDrawingsPrimitive, and pointer/keyboard interaction on the
// container creates, selects and drags them -- drawings are props in and
// drawingAdd/drawingUpdate/drawingSelect events out; the pane owns state.

import {
  CandlestickSeries,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type LogicalRange,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { onMounted, onUnmounted, ref, watch } from "vue";

import type { Candle } from "../../shared/candle.js";
import {
  buildDrawingRenderItems,
  DEFAULT_DRAWING_COLOR,
  FIB_LABEL_MIN_PITCH_PX,
  hitTestDrawingItems,
  snapAnchorToOHLC,
  type Drawing,
  type DrawingAnchor,
  type DrawingPart,
  type DrawingView,
} from "../../shared/drawing.js";
import type { PineCandle, PineSeriesView } from "../../shared/pine.js";
import { CHART_THEME } from "../chart-theme";
import { ManualDrawingsPrimitive, type ManualDrawingStore } from "../drawings/manual-drawings";
import { PlotSeriesManager } from "../pine/chart-series";
import {
  ScriptGraphicsPrimitive,
  type GraphicsItem,
  type GraphicsStore,
} from "../pine/script-graphics";
import type { DrawingTool } from "../stores/drawing-store";

/** The bar under the crosshair, in displayed-series values. */
export interface HoverBar {
  readonly timeMs: number;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
}

/** One strategy trade marker, built by the pane from the run's trades. */
export interface TradeMarker {
  readonly timeMs: number;
  readonly position: "aboveBar" | "belowBar";
  readonly shape: "arrowUp" | "arrowDown";
  readonly color: string;
  readonly text: string;
}

interface Props {
  candles: readonly Candle[];
  liveCandle?: Candle | undefined;
  height?: number | undefined;
  /** The active script's main-pane plot series, when this pane is targeted. */
  plotSeries?: readonly PineSeriesView[] | undefined;
  /** The same candles in engine shape, for plot-series time alignment. */
  plotCandles?: readonly PineCandle[] | undefined;
  graphicsItems?: readonly GraphicsItem[] | undefined;
  graphicsBarTimes?: readonly number[] | undefined;
  tradeMarkers?: readonly TradeMarker[] | undefined;
  /** The debugger's halted bar (Phase 4): marked + crosshair parked on it. */
  debugBarTimeMs?: number | undefined;
  /** This pane's manual drawings, already filtered to the pane. */
  drawings?: readonly Drawing[] | undefined;
  /** The active pointer tool; "cursor" selects and drags drawings. */
  drawingTool?: DrawingTool | undefined;
  /** Magnet: new and dragged anchors snap to the candle's OHLC. */
  magnet?: boolean | undefined;
  selectedDrawingId?: string | undefined;
  /** The layout pane slot new drawings belong to. */
  paneIndex?: number | undefined;
}

const props = withDefaults(defineProps<Props>(), { height: 320 });

const emit = defineEmits<{
  crosshair: [bar: HoverBar | undefined];
  rangeChange: [range: LogicalRange | null];
  drawingAdd: [drawing: Drawing];
  drawingUpdate: [drawing: Drawing];
  drawingSelect: [id: string | undefined];
  drawingDeleteSelected: [];
}>();

const container = ref<HTMLDivElement | undefined>(undefined);
let _chart: IChartApi | undefined;
let _series: ISeriesApi<"Candlestick"> | undefined;
let _resizeObserver: ResizeObserver | undefined;
let _lastBarTimeMs = 0;
let _manager: PlotSeriesManager | undefined;
let _tradeMarkersPlugin: ISeriesMarkersPluginApi<Time> | undefined;
let _debugMarkersPlugin: ISeriesMarkersPluginApi<Time> | undefined;

/** The app accent (muted violet) for the debugger's halt marker. */
const DEBUG_ACCENT = "#9a8ac6";
let _barColors: ReadonlyMap<number, string> = new Map();
const _graphicsStore: GraphicsStore = { items: [], barTimesSec: [] };
let _bottomPrimitive: ScriptGraphicsPrimitive | undefined;
let _topPrimitive: ScriptGraphicsPrimitive | undefined;

// --- Manual drawings (Phase 5) ---
// Render items are recomputed from the drawing data whenever the props,
// the visible range or the size change; pointer drags run against a local
// override map (render-only) and are emitted once, on pointerup.

const _drawingStore: ManualDrawingStore = { items: [] };
let _drawingPrimitive: ManualDrawingsPrimitive | undefined;
/** The in-progress new drawing (first anchor placed, second following). */
let _draft: Drawing | undefined;
/** True once the first click of a click-click creation has landed. */
let _draftAwaitingSecondClick = false;
let _draftStartPixel: { x: number; y: number } | undefined;
/** Render-only copies of drawings being dragged, by drawing id. */
const _dragOverrides = new Map<string, Drawing>();

interface DragState {
  readonly id: string;
  readonly part: DrawingPart;
  /** The pointer anchor where the drag started (unsnapped). */
  readonly start: DrawingAnchor;
  readonly original: Drawing;
  moved: boolean;
}

let _drag: DragState | undefined;

function activeTool(): DrawingTool {
  return props.drawingTool ?? "cursor";
}

/** The drawings as currently rendered: props, drag overrides, draft. */
function renderedDrawings(): readonly Drawing[] {
  const base = (props.drawings ?? []).map((drawing) => _dragOverrides.get(drawing.id) ?? drawing);
  return _draft ? [...base, _draft] : base;
}

function refreshDrawingItems(): void {
  if (!_chart || !_series || !container.value) {
    return;
  }
  const timeScale = _chart.timeScale();
  let barSpacing = 0;
  try {
    barSpacing = timeScale.options().barSpacing;
  } catch {
    barSpacing = 0;
  }
  const series = _series;
  const view: DrawingView = {
    timeToX: (timeSec) => timeScale.timeToCoordinate(timeSec as UTCTimestamp),
    priceToY: (price) => series.priceToCoordinate(price),
    width: container.value.clientWidth,
    height: container.value.clientHeight,
    showFibLabels: barSpacing >= FIB_LABEL_MIN_PITCH_PX,
  };
  _drawingStore.items = buildDrawingRenderItems(renderedDrawings(), view, props.selectedDrawingId);
  _drawingPrimitive?.requestRedraw();
}

/**
 * Lock the chart's own scroll/scale while a drawing tool is active or a
 * drag/draft is in progress, so pointer gestures belong to the drawings.
 */
function applyInteractionLock(): void {
  if (!_chart) {
    return;
  }
  const locked = activeTool() !== "cursor" || _drag !== undefined || _draft !== undefined;
  _chart.applyOptions({ handleScroll: !locked, handleScale: !locked });
}

/** Snap a time (epoch ms) to the nearest displayed candle's open time. */
function snapTimeToCandle(timeMs: number): number {
  let best: number | undefined;
  for (const candle of props.candles) {
    if (best === undefined || Math.abs(candle.timeMs - timeMs) < Math.abs(best - timeMs)) {
      best = candle.timeMs;
    }
  }
  return best ?? timeMs;
}

/**
 * Convert a container pixel to an anchor: the time snaps to the nearest
 * candle, and with the magnet on the price snaps to that candle's OHLC.
 * `raw` skips the magnet (drag deltas must not snap).
 */
function pixelToAnchor(x: number, y: number, raw = false): DrawingAnchor | undefined {
  if (!_chart || !_series) {
    return undefined;
  }
  const time = _chart.timeScale().coordinateToTime(x);
  const price = _series.coordinateToPrice(y);
  if (time === null || typeof time !== "number" || price === null) {
    return undefined;
  }
  const anchor: DrawingAnchor = { timeMs: snapTimeToCandle(time * 1000), price };
  return props.magnet && !raw ? snapAnchorToOHLC(anchor, props.candles) : anchor;
}

function containerPixel(event: PointerEvent): { x: number; y: number } {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function cancelDraft(): void {
  _draft = undefined;
  _draftAwaitingSecondClick = false;
  _draftStartPixel = undefined;
  applyInteractionLock();
  refreshDrawingItems();
}

function completeDraft(anchor: DrawingAnchor): void {
  if (!_draft) {
    return;
  }
  const finished: Drawing = { ..._draft, anchors: [_draft.anchors[0], anchor] };
  _draft = undefined;
  _draftAwaitingSecondClick = false;
  _draftStartPixel = undefined;
  applyInteractionLock();
  emit("drawingAdd", finished);
  refreshDrawingItems();
}

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0 || !_chart) {
    return;
  }
  const { x, y } = containerPixel(event);
  const anchor = pixelToAnchor(x, y);
  if (!anchor) {
    return;
  }
  const tool = activeTool();
  if (tool !== "cursor") {
    if (_draft && _draftAwaitingSecondClick) {
      completeDraft(anchor);
      return;
    }
    if (!_draft) {
      _draft = {
        id: crypto.randomUUID(),
        paneIndex: props.paneIndex ?? 0,
        kind: tool,
        anchors: [anchor, anchor],
        color: DEFAULT_DRAWING_COLOR,
      };
      _draftStartPixel = { x, y };
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
      applyInteractionLock();
      refreshDrawingItems();
    }
    return;
  }
  const hit = hitTestDrawingItems(_drawingStore.items, x, y);
  if (!hit) {
    emit("drawingSelect", undefined);
    return;
  }
  const target = (props.drawings ?? []).find((drawing) => drawing.id === hit.drawingId);
  if (!target) {
    return;
  }
  if (props.selectedDrawingId !== hit.drawingId) {
    emit("drawingSelect", hit.drawingId);
  }
  const start = pixelToAnchor(x, y, true);
  if (!start) {
    return;
  }
  _drag = { id: hit.drawingId, part: hit.part, start, original: target, moved: false };
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  applyInteractionLock();
}

function draggedDrawing(current: DrawingAnchor): Drawing | undefined {
  const drag = _drag;
  if (!drag) {
    return undefined;
  }
  const [first, second] = drag.original.anchors;
  if (drag.part === "body") {
    const deltaTime = current.timeMs - drag.start.timeMs;
    const deltaPrice = current.price - drag.start.price;
    return {
      ...drag.original,
      anchors: [
        { timeMs: snapTimeToCandle(first.timeMs + deltaTime), price: first.price + deltaPrice },
        {
          timeMs: snapTimeToCandle(second.timeMs + deltaTime),
          price: second.price + deltaPrice,
        },
      ],
    };
  }
  const index = drag.part === "anchor-0" ? 0 : 1;
  const anchors: [DrawingAnchor, DrawingAnchor] =
    index === 0 ? [current, second] : [first, current];
  return { ...drag.original, anchors };
}

function onPointerMove(event: PointerEvent): void {
  const { x, y } = containerPixel(event);
  if (_draft) {
    const anchor = pixelToAnchor(x, y);
    if (anchor) {
      _draft = { ..._draft, anchors: [_draft.anchors[0], anchor] };
      refreshDrawingItems();
    }
    return;
  }
  if (_drag) {
    const anchor = pixelToAnchor(x, y, _drag.part === "body");
    if (!anchor) {
      return;
    }
    const updated = draggedDrawing(anchor);
    if (updated) {
      _drag.moved = true;
      _dragOverrides.set(_drag.id, updated);
      refreshDrawingItems();
    }
  }
}

function onPointerUp(event: PointerEvent): void {
  if (_draft && !_draftAwaitingSecondClick) {
    const { x, y } = containerPixel(event);
    const start = _draftStartPixel;
    const moved = start !== undefined && Math.hypot(x - start.x, y - start.y) > 3;
    if (moved) {
      const anchor = pixelToAnchor(x, y);
      if (anchor) {
        completeDraft(anchor);
        return;
      }
    }
    // A plain click: the draft stays open and the next click completes it.
    _draftAwaitingSecondClick = true;
    return;
  }
  if (_drag) {
    const updated = _dragOverrides.get(_drag.id);
    _dragOverrides.delete(_drag.id);
    const wasMoved = _drag.moved;
    _drag = undefined;
    applyInteractionLock();
    if (wasMoved && updated) {
      emit("drawingUpdate", updated);
    }
    refreshDrawingItems();
  }
}

function onPointerCancel(): void {
  if (_drag) {
    _dragOverrides.delete(_drag.id);
    _drag = undefined;
    applyInteractionLock();
    refreshDrawingItems();
  }
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    if (_draft) {
      cancelDraft();
    } else if (props.selectedDrawingId !== undefined) {
      emit("drawingSelect", undefined);
    }
    return;
  }
  if (event.key === "Delete" || event.key === "Backspace") {
    const selected = (props.drawings ?? []).some(
      (drawing) => drawing.id === props.selectedDrawingId,
    );
    if (selected) {
      event.preventDefault();
      emit("drawingDeleteSelected");
    }
  }
}

function toBar(candle: Candle): {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  color?: string;
  wickColor?: string;
  borderColor?: string;
} {
  const override = _barColors.get(Math.floor(candle.timeMs / 1000));
  return {
    time: Math.floor(candle.timeMs / 1000) as UTCTimestamp,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
    ...(override !== undefined
      ? { color: override, wickColor: override, borderColor: override }
      : {}),
  };
}

function applyCandles(candles: readonly Candle[]): void {
  if (!_series) {
    return;
  }
  _series.setData(candles.map(toBar));
  const last = candles[candles.length - 1];
  _lastBarTimeMs = last ? last.timeMs : 0;
  _chart?.timeScale().scrollToRealTime();
}

function applyLive(candle: Candle | undefined): void {
  if (!_series || !candle) {
    return;
  }
  // Lightweight Charts rejects an update older than the last bar.
  if (candle.timeMs < _lastBarTimeMs) {
    return;
  }
  _series.update(toBar(candle));
  _lastBarTimeMs = candle.timeMs;
}

function applyPlots(): void {
  if (!_manager) {
    return;
  }
  _barColors = _manager.setSeries(props.plotSeries ?? [], props.plotCandles ?? []);
  // Barcolor overrides live inside the candle data: re-apply it.
  applyCandles(props.candles);
  applyLive(props.liveCandle);
}

function applyGraphics(): void {
  _graphicsStore.items = props.graphicsItems ?? [];
  _graphicsStore.barTimesSec = props.graphicsBarTimes ?? [];
  _bottomPrimitive?.requestRedraw();
  _topPrimitive?.requestRedraw();
}

function applyTradeMarkers(): void {
  if (!_series) {
    return;
  }
  if (_tradeMarkersPlugin) {
    _tradeMarkersPlugin.detach();
    _tradeMarkersPlugin = undefined;
  }
  const markers = props.tradeMarkers ?? [];
  if (markers.length === 0) {
    return;
  }
  const seriesMarkers: SeriesMarker<Time>[] = markers.map((marker) => ({
    time: Math.floor(marker.timeMs / 1000) as UTCTimestamp,
    position: marker.position,
    shape: marker.shape,
    color: marker.color,
    text: marker.text,
  }));
  seriesMarkers.sort((a, b) => (a.time as number) - (b.time as number));
  _tradeMarkersPlugin = createSeriesMarkers(_series, seriesMarkers);
}

function applyDebugMarker(): void {
  if (!_series || !_chart) {
    return;
  }
  if (_debugMarkersPlugin) {
    _debugMarkersPlugin.detach();
    _debugMarkersPlugin = undefined;
  }
  if (props.debugBarTimeMs === undefined) {
    _chart.clearCrosshairPosition();
    return;
  }
  const timeSec = Math.floor(props.debugBarTimeMs / 1000) as UTCTimestamp;
  _debugMarkersPlugin = createSeriesMarkers(_series, [
    {
      time: timeSec,
      position: "inBar",
      shape: "circle",
      color: DEBUG_ACCENT,
      text: "Debug halt",
    },
  ]);
  const candle = props.candles.find((entry) => entry.timeMs === props.debugBarTimeMs);
  if (candle) {
    _chart.setCrosshairPosition(candle.close, timeSec, _series);
  }
}

/** Apply a visible logical range from a sibling chart (sub-pane sync). */
function applyRange(range: LogicalRange | null): void {
  if (_chart && range) {
    _chart.timeScale().setVisibleLogicalRange(range);
  }
}

defineExpose({ applyRange });

onMounted(() => {
  if (!container.value) {
    return;
  }
  _chart = createChart(container.value, {
    height: props.height,
    layout: {
      background: { color: CHART_THEME.background },
      textColor: CHART_THEME.text,
      fontFamily: "Consolas, 'Cascadia Code', monospace",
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
  });
  _series = _chart.addSeries(CandlestickSeries, {
    upColor: CHART_THEME.up,
    downColor: CHART_THEME.down,
    wickUpColor: CHART_THEME.up,
    wickDownColor: CHART_THEME.down,
    borderVisible: false,
  });
  _manager = new PlotSeriesManager(_chart, () => _series);
  _bottomPrimitive = new ScriptGraphicsPrimitive(_graphicsStore, "bottom");
  _topPrimitive = new ScriptGraphicsPrimitive(_graphicsStore, "top");
  _series.attachPrimitive(_bottomPrimitive);
  _series.attachPrimitive(_topPrimitive);
  _drawingPrimitive = new ManualDrawingsPrimitive(_drawingStore);
  _series.attachPrimitive(_drawingPrimitive);
  _chart.subscribeCrosshairMove((param) => {
    if (!_series) {
      emit("crosshair", undefined);
      return;
    }
    const data = param.seriesData.get(_series);
    if (!data || !("open" in data)) {
      emit("crosshair", undefined);
      return;
    }
    emit("crosshair", {
      timeMs: (data.time as number) * 1000,
      open: data.open,
      high: data.high,
      low: data.low,
      close: data.close,
    });
  });
  _chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
    emit("rangeChange", range);
    refreshDrawingItems();
  });
  applyCandles(props.candles);
  applyLive(props.liveCandle);
  applyPlots();
  applyGraphics();
  applyTradeMarkers();
  applyDebugMarker();
  refreshDrawingItems();
  applyInteractionLock();
  _resizeObserver = new ResizeObserver((entries) => {
    const entry = entries[0];
    if (entry && _chart) {
      _chart.applyOptions({ width: entry.contentRect.width });
      refreshDrawingItems();
    }
  });
  _resizeObserver.observe(container.value);
});

watch(
  () => props.candles,
  (candles) => {
    applyCandles(candles);
    refreshDrawingItems();
  },
);

watch(
  () => [props.drawings, props.selectedDrawingId],
  () => {
    refreshDrawingItems();
  },
  { deep: false },
);

watch(
  () => props.drawingTool,
  () => {
    // Switching away from a drawing tool abandons an unfinished draft.
    if (activeTool() === "cursor" && _draft) {
      cancelDraft();
    }
    applyInteractionLock();
  },
);

watch(
  () => props.liveCandle,
  (candle) => {
    applyLive(candle);
  },
);

watch(() => [props.plotSeries, props.plotCandles], applyPlots, { deep: false });
watch(() => [props.graphicsItems, props.graphicsBarTimes], applyGraphics, { deep: false });
watch(() => props.tradeMarkers, applyTradeMarkers, { deep: false });
watch(() => props.debugBarTimeMs, applyDebugMarker, { deep: false });

onUnmounted(() => {
  _resizeObserver?.disconnect();
  _tradeMarkersPlugin?.detach();
  _debugMarkersPlugin?.detach();
  _manager?.dispose();
  _chart?.remove();
  _chart = undefined;
  _series = undefined;
  _manager = undefined;
});
</script>

<template>
  <div
    ref="container"
    class="candle-chart"
    data-testid="candle-chart"
    tabindex="0"
    :style="{ cursor: activeTool() !== 'cursor' ? 'crosshair' : 'default' }"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @keydown="onKeyDown"
  />
</template>

<style scoped>
.candle-chart {
  width: 100%;
}
</style>
