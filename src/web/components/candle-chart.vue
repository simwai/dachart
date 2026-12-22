<script setup lang="ts">
// One candlestick panel on Lightweight Charts v5. The chart is imperative and
// owns its DOM subtree inside the container div; Vue owns everything around
// it (the pattern proven by the Phase 0 drawing spike).

import {
  CandlestickSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { onMounted, onUnmounted, ref, watch } from "vue";

import type { Candle } from "../../shared/candle.js";

interface Props {
  candles: readonly Candle[];
  liveCandle?: Candle | undefined;
  height?: number | undefined;
}

const props = withDefaults(defineProps<Props>(), { height: 320 });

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
      background: { color: "#12161d" },
      textColor: "#8b94a3",
      fontFamily: "Consolas, 'Cascadia Code', monospace",
    },
    grid: {
      vertLines: { color: "#1b212b" },
      horzLines: { color: "#1b212b" },
    },
    timeScale: { timeVisible: true, secondsVisible: false },
  });
  _series = _chart.addSeries(CandlestickSeries, {
    upColor: "#22d3ee",
    downColor: "#e879f9",
    wickUpColor: "#22d3ee",
    wickDownColor: "#e879f9",
    borderVisible: false,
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
