<script setup lang="ts">
// The result detail's price chart: market candles with the run's trades
// as markers and any overlay series plot drawn from the exact values the
// research engine computed -- nothing is recomputed in the browser, so
// what is on screen is bit-for-bit the backtest's own series.
import {
  CandlestickSeries,
  createChart,
  createSeriesMarkers,
  LineSeries,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type LineData,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts'
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import type { Candle } from '@dachart/shared/candle.interface.js'
import type { ResultTrade } from '@dachart/shared/results.js'
import { type SeriesPlotView } from '@dachart/shared/series-plot-view.interface.js'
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
  trades: readonly ResultTrade[]
  /** Overlay-placement plots only; panel plots get their own chart. */
  plots: readonly SeriesPlotView[]
  height?: number | undefined
}

const props = withDefaults(defineProps<Props>(), { height: 320 })

const { t } = useI18n()

const FALLBACK_COLORS: readonly string[] = ['#9a8ac6', '#7d9fc4', '#c4a97d', '#5ca89d']

const container = ref<HTMLDivElement | undefined>(undefined)
const settings = useSettingsStore()
let _chart: IChartApi | undefined
let _series: ISeriesApi<'Candlestick'> | undefined
let _lineApis: Array<ISeriesApi<'Line'>> = []
let _markersPlugin: ISeriesMarkersPluginApi<Time> | undefined
let _resizeObserver: ResizeObserver | undefined

function toLineData(
  points: ReadonlyArray<{ readonly timeMs: number; readonly value: number | null }>,
): Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>> {
  const data: Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>> = points.map((point) => {
    const time = Math.floor(point.timeMs / 1000) as UTCTimestamp
    return point.value === null ? { time } : { time, value: point.value }
  })
  data.sort((a, b) => (a.time as number) - (b.time as number))
  return data
}

function applyAll(): void {
  if (!_chart || !_series) {
    return
  }
  const chartTheme = chartThemeFor(settings.appTheme)
  _series.setData(
    props.candles.map((candle) => ({
      time: Math.floor(candle.timeMs / 1000) as UTCTimestamp,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
    })),
  )
  for (const api of _lineApis) {
    _chart.removeSeries(api)
  }
  _lineApis = []
  let colorIndex = 0
  for (const plot of props.plots) {
    for (const line of plot.lines) {
      const api = _chart.addSeries(LineSeries, {
        color: line.color ?? FALLBACK_COLORS[colorIndex % FALLBACK_COLORS.length] ?? '#9a8ac6',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        title: line.name,
      })
      colorIndex += 1
      api.setData(toLineData(line.points))
      _lineApis.push(api)
    }
    // A band renders as its two edges: Lightweight Charts has no filled
    // band primitive, and two honest lines beat a faked fill.
    for (const band of plot.bands) {
      for (const edge of [band.upper, band.lower]) {
        const api = _chart.addSeries(LineSeries, {
          color: band.color ?? FALLBACK_COLORS[colorIndex % FALLBACK_COLORS.length] ?? '#9a8ac6',
          lineWidth: 1,
          lineStyle: 2,
          priceLineVisible: false,
          lastValueVisible: false,
          title: band.name,
        })
        api.setData(toLineData(edge))
        _lineApis.push(api)
      }
      colorIndex += 1
    }
  }
  if (_markersPlugin) {
    _markersPlugin.detach()
    _markersPlugin = undefined
  }
  const markers: Array<SeriesMarker<Time>> = []
  for (const trade of props.trades) {
    const long = trade.direction === 'long'
    markers.push({
      time: Math.floor(trade.entryTimeMs / 1000) as UTCTimestamp,
      position: long ? 'belowBar' : 'aboveBar',
      shape: long ? 'arrowUp' : 'arrowDown',
      color: long ? chartTheme.up : chartTheme.down,
      text:
        trade.rMultiple === undefined
          ? t('tester.chart.entry')
          : t('tester.chart.entryWithR', { r: trade.rMultiple.toFixed(2) }),
    })
    markers.push({
      time: Math.floor(trade.exitTimeMs / 1000) as UTCTimestamp,
      position: long ? 'aboveBar' : 'belowBar',
      shape: long ? 'arrowDown' : 'arrowUp',
      color: long ? chartTheme.up : chartTheme.down,
      text: trade.exitReason ?? t('tester.chart.exit'),
    })
  }
  for (const plot of props.plots) {
    for (const marker of plot.markers) {
      markers.push({
        time: Math.floor(marker.timeMs / 1000) as UTCTimestamp,
        position:
          marker.position === 'below'
            ? 'belowBar'
            : marker.position === 'in'
              ? 'inBar'
              : 'aboveBar',
        shape: 'circle',
        color: marker.color ?? '#9a8ac6',
        text: marker.text ?? '',
      })
    }
  }
  if (markers.length > 0) {
    markers.sort((a, b) => (a.time as number) - (b.time as number))
    _markersPlugin = createSeriesMarkers(_series, markers)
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

watch(() => [props.candles, props.trades, props.plots], applyAll, { deep: false })

// The chart widget is an external system the theme state syncs into:
// applyAll rebuilds the markers, whose colours come from the theme.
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
    applyAll()
  },
)

onUnmounted(() => {
  _resizeObserver?.disconnect()
  _markersPlugin?.detach()
  _chart?.remove()
  _chart = undefined
  _series = undefined
  _lineApis = []
})
</script>

<template>
  <div
    ref="container"
    class="result-chart"
    :style="{ height: `${props.height}px` }"
    data-testid="result-chart"
  />
</template>

<style scoped>
.result-chart {
  width: 100%;
  flex: none;
  overflow: hidden;
}
</style>
