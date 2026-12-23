<script setup lang="ts">
// A script's sub-pane: the indicator series the engine marked
// `pane: "sub"` (oscillators, MACD, ...) on their own small chart under
// the price pane, plus the script's drawings when the script is not an
// overlay (their y values live in indicator space). The graphics
// primitives host on the first plot series the manager created -- its
// price scale is the pane's scale, which is what drawing coordinates
// must convert through. Visible range syncs with the main chart via the
// pane component, both ways.

import {
  createChart,
  type IChartApi,
  type ISeriesApi,
  type LogicalRange,
} from "lightweight-charts";
import { onMounted, onUnmounted, ref, watch } from "vue";

import type { PineCandle, PineSeriesView } from "../../shared/pine.js";
import { CHART_THEME } from "../chart-theme";
import { PlotSeriesManager } from "../pine/chart-series";
import {
  ScriptGraphicsPrimitive,
  type GraphicsItem,
  type GraphicsStore,
} from "../pine/script-graphics";

interface Props {
  series: readonly PineSeriesView[];
  candles: readonly PineCandle[];
  graphicsItems?: readonly GraphicsItem[] | undefined;
  graphicsBarTimes?: readonly number[] | undefined;
  height?: number | undefined;
}

const props = withDefaults(defineProps<Props>(), { height: 150 });

const emit = defineEmits<{ rangeChange: [range: LogicalRange | null] }>();

const container = ref<HTMLDivElement | undefined>(undefined);
let _chart: IChartApi | undefined;
let _manager: PlotSeriesManager | undefined;
let _resizeObserver: ResizeObserver | undefined;
const _graphicsStore: GraphicsStore = { items: [], barTimesSec: [] };
let _bottomPrimitive: ScriptGraphicsPrimitive | undefined;
let _topPrimitive: ScriptGraphicsPrimitive | undefined;
let _primitiveHost: ISeriesApi<"Line" | "Histogram" | "Candlestick"> | undefined;

function syncPrimitiveHost(): void {
  const host = _manager?.firstRenderSeries();
  if (host === _primitiveHost) {
    _bottomPrimitive?.requestRedraw();
    _topPrimitive?.requestRedraw();
    return;
  }
  if (_primitiveHost && _bottomPrimitive && _topPrimitive) {
    _primitiveHost.detachPrimitive(_bottomPrimitive);
    _primitiveHost.detachPrimitive(_topPrimitive);
  }
  _primitiveHost = host;
  if (host && _bottomPrimitive && _topPrimitive) {
    host.attachPrimitive(_bottomPrimitive);
    host.attachPrimitive(_topPrimitive);
  }
}

function applyAll(): void {
  if (!_manager || !_chart) {
    return;
  }
  _manager.setSeries(props.series, props.candles);
  _graphicsStore.items = props.graphicsItems ?? [];
  _graphicsStore.barTimesSec = props.graphicsBarTimes ?? [];
  syncPrimitiveHost();
  _chart.timeScale().scrollToRealTime();
}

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
  _manager = new PlotSeriesManager(_chart, () => undefined);
  _bottomPrimitive = new ScriptGraphicsPrimitive(_graphicsStore, "bottom");
  _topPrimitive = new ScriptGraphicsPrimitive(_graphicsStore, "top");
  _chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
    emit("rangeChange", range);
  });
  applyAll();
  _resizeObserver = new ResizeObserver((entries) => {
    const entry = entries[0];
    if (entry && _chart) {
      _chart.applyOptions({ width: entry.contentRect.width });
    }
  });
  _resizeObserver.observe(container.value);
});

watch(() => [props.series, props.candles, props.graphicsItems], applyAll, { deep: false });

onUnmounted(() => {
  _resizeObserver?.disconnect();
  if (_primitiveHost && _bottomPrimitive && _topPrimitive) {
    _primitiveHost.detachPrimitive(_bottomPrimitive);
    _primitiveHost.detachPrimitive(_topPrimitive);
  }
  _manager?.dispose();
  _chart?.remove();
  _chart = undefined;
  _manager = undefined;
  _primitiveHost = undefined;
});
</script>

<template>
  <div ref="container" class="sub-pane-chart" data-testid="sub-pane-chart" />
</template>

<style scoped>
.sub-pane-chart {
  width: 100%;
}
</style>
