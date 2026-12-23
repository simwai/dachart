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
import type { PineCandle, PineSeriesView } from "../../shared/pine.js";
import { CHART_THEME } from "../chart-theme";
import { PlotSeriesManager } from "../pine/chart-series";
import {
  ScriptGraphicsPrimitive,
  type GraphicsItem,
  type GraphicsStore,
} from "../pine/script-graphics";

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
}

const props = withDefaults(defineProps<Props>(), { height: 320 });

const emit = defineEmits<{
  crosshair: [bar: HoverBar | undefined];
  rangeChange: [range: LogicalRange | null];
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
  });
  applyCandles(props.candles);
  applyLive(props.liveCandle);
  applyPlots();
  applyGraphics();
  applyTradeMarkers();
  applyDebugMarker();
  _resizeObserver = new ResizeObserver((entries) => {
    const entry = entries[0];
    if (entry && _chart) {
      _chart.applyOptions({ width: entry.contentRect.width });
    }
  });
  _resizeObserver.observe(container.value);
});

watch(
  () => props.candles,
  (candles) => {
    applyCandles(candles);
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
  <div ref="container" class="candle-chart" data-testid="candle-chart" />
</template>

<style scoped>
.candle-chart {
  width: 100%;
}
</style>
