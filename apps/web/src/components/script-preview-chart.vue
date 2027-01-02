<script setup lang="ts">
// The script page's preview chart: the tagged symbol's candles with
// the published script's main-pane line plots drawn from the values
// the Pine engine itself computed for this page — the same honesty
// rule as the result chart (nothing recomputed for display).
import {
  CandlestickSeries,
  createChart,
  LineSeries,
  type IChartApi,
  type ISeriesApi,
  type LineData,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts'
import { onMounted, onUnmounted, ref, watch } from 'vue'

import type { Candle } from '@dachart/shared/candle.interface.js'
import { type PineSeriesView } from '@dachart/shared/pine-series-view.interface.js'
import { useSettingsStore } from '../stores/settings-store'
import {
  applyCandleSeriesTheme,
  applyChartTheme,
  CHART_FONT_FAMILY,
  CHART_FONT_SIZE_PX,
  chartThemeFor,
} from '../utils/chart/chart-theme'

interface Props {
  candles: readonly Candle[]
  series: readonly PineSeriesView[]
  height?: number | undefined
}

const props = withDefaults(defineProps<Props>(), { height: 300 })

const FALLBACK_COLORS: readonly string[] = ['#9a8ac6', '#7d9fc4', '#c4a97d', '#5ca89d']

const container = ref<HTMLDivElement | undefined>(undefined)
const settings = useSettingsStore()
let _chart: IChartApi | undefined
let _series: ISeriesApi<'Candlestick'> | undefined
let _lineApis: Array<ISeriesApi<'Line'>> = []
let _resizeObserver: ResizeObserver | undefined

function lineData(
  series: PineSeriesView,
): Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>> {
  const data: Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>> = []
  for (const [index, point] of series.data.entries()) {
    const candle = props.candles[index]
    if (candle === undefined) {
      continue
    }
    const time = Math.floor(candle.timeMs / 1000) as UTCTimestamp
    if (
      point !== null &&
      'value' in point &&
      typeof point.value === 'number' &&
      Number.isFinite(point.value)
    ) {
      data.push({ time, value: point.value })
    } else {
      data.push({ time })
    }
  }
  return data
}

function applyAll(): void {
  if (!_chart || !_series) {
    return
  }
  _series.setData(
    props.candles.map((candle) => ({
      time: Math.floor(candle.timeMs / 1000) as UTCTimestamp,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
    })),
  )
  const chart = _chart
  for (const api of _lineApis) {
    chart.removeSeries(api)
  }
  _lineApis = []
  const lines = props.series.filter((entry) => entry.pane === 'main' && entry.type === 'line')
  for (const [index, entry] of lines.entries()) {
    const api = chart.addSeries(LineSeries, {
      color: entry.color ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length] ?? '#9a8ac6',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    })
    api.setData(lineData(entry))
    _lineApis.push(api)
  }
  _chart.timeScale().fitContent()
}

onMounted(() => {
  if (!container.value) {
    return
  }
  const chartTheme = chartThemeFor(settings.appTheme)
  _chart = createChart(container.value, {
    width: container.value.clientWidth,
    height: props.height,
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
  _series = _chart.addSeries(CandlestickSeries, {
    upColor: chartTheme.up,
    downColor: chartTheme.down,
    wickUpColor: chartTheme.up,
    wickDownColor: chartTheme.down,
    borderVisible: false,
  })
  applyAll()
  _resizeObserver = new ResizeObserver((entries) => {
    const entry = entries[0]
    if (entry && _chart) {
      _chart.resize(entry.contentRect.width, props.height)
    }
  })
  _resizeObserver.observe(container.value)
})

watch(() => [props.candles, props.series], applyAll, { deep: false })

// The chart widget is an external system the theme state syncs into.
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
  },
)

onUnmounted(() => {
  _resizeObserver?.disconnect()
  _chart?.remove()
})
</script>

<template>
  <div ref="container" class="w-full" data-testid="script-preview-chart" />
</template>
