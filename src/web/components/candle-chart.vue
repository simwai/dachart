<script setup lang="ts">
// One candlestick panel on Lightweight Charts v5. The chart is imperative and
// owns its DOM subtree inside the container div; Vue owns everything around
// it (the pattern proven by the Phase 0 drawing spike). Phase 2 adds the
// crosshair feed the data window renders and the decided palette.

import {
  CandlestickSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { onMounted, onUnmounted, ref, watch } from "vue";

import type { Candle } from "../../shared/candle.js";
import { CHART_THEME } from "../chart-theme";

/** The bar under the crosshair, in displayed-series values. */
export interface HoverBar {
  readonly timeMs: number;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
}

interface Props {
  candles: readonly Candle[];
  liveCandle?: Candle | undefined;
  height?: number | undefined;
}

const props = withDefaults(defineProps<Props>(), { height: 320 });

const emit = defineEmits<{ crosshair: [bar: HoverBar | undefined] }>();

const container = ref<HTMLDivElement | undefined>(undefined);
let _chart: IChartApi | undefined;
let _series: ISeriesApi<"Candlestick"> | undefined;
let _resizeObserver: ResizeObserver | undefined;
let _lastBarTimeMs = 0;

function toBar(candle: Candle): {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
} {
  return {
    time: Math.floor(candle.timeMs / 1000) as UTCTimestamp,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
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
  applyCandles(props.candles);
  applyLive(props.liveCandle);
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

onUnmounted(() => {
  _resizeObserver?.disconnect();
  _chart?.remove();
  _chart = undefined;
  _series = undefined;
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
