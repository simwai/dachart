<script setup lang="ts">
// A read-only multi-series line chart: equity curves and panel-placement
// series plots share it, because both are "values over time" with no
// interaction beyond inspection.
import {
  createChart,
  LineSeries,
  type IChartApi,
  type ISeriesApi,
  type LineData,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts'
import { onMounted, onUnmounted, ref, watch } from 'vue'

import { useSettingsStore } from '../stores/settings-store'
import {
  applyChartTheme,
  CHART_FONT_FAMILY,
  CHART_FONT_SIZE_PX,
  chartThemeFor,
} from '../utils/chart/chart-theme'

export interface LineChartSeries {
  readonly name: string
  readonly color?: string | undefined
  readonly points: readonly { readonly timeMs: number; readonly value: number | null }[]
}

interface Props {
  series: readonly LineChartSeries[]
  height?: number | undefined
}

const props = withDefaults(defineProps<Props>(), { height: 180 })

const FALLBACK_COLORS: readonly string[] = ['#9a8ac6', '#5ca89d', '#c58b93', '#7d9fc4', '#c4a97d']

const container = ref<HTMLDivElement | undefined>(undefined)
const settings = useSettingsStore()
let _chart: IChartApi | undefined
let _seriesApis: ISeriesApi<'Line'>[] = []
let _resizeObserver: ResizeObserver | undefined

function applyAll(): void {
  if (!_chart) {
    return
  }
  for (const api of _seriesApis) {
    _chart.removeSeries(api)
  }
  _seriesApis = []
  for (const [index, entry] of props.series.entries()) {
    if (!_chart) {
      continue
    }
    const api = _chart.addSeries(LineSeries, {
      color: entry.color ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length] ?? '#9a8ac6',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      title: entry.name,
    })
    // A null point is whitespace, not a zero: the gap stays a gap.
    const data: (LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>)[] = entry.points.map(
      (point) => {
        const time = Math.floor(point.timeMs / 1000) as UTCTimestamp
        return point.value === null ? { time } : { time, value: point.value }
      },
    )
    data.sort((a, b) => (a.time as number) - (b.time as number))
    api.setData(data)
    _seriesApis.push(api)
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
  applyAll()
  _resizeObserver = new ResizeObserver((entries) => {
    const entry = entries[0]
    if (entry && _chart) {
      _chart.resize(entry.contentRect.width, props.height)
    }
  })
  _resizeObserver.observe(container.value)
})

watch(() => props.series, applyAll, { deep: false })

// The chart widget is an external system the theme state syncs into.
watch(
  () => settings.appTheme,
  (theme) => {
    if (_chart) {
      applyChartTheme(_chart, chartThemeFor(theme))
    }
  },
)

onUnmounted(() => {
  _resizeObserver?.disconnect()
  _chart?.remove()
  _chart = undefined
  _seriesApis = []
})
</script>

<template>
  <div
    ref="container"
    class="line-chart"
    :style="{ height: `${props.height}px` }"
    data-testid="line-chart"
  />
</template>

<style scoped>
.line-chart {
  width: 100%;
  flex: none;
  overflow: hidden;
}
</style>
