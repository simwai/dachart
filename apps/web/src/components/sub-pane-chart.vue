<script setup lang="ts">
import {
  PhArrowDown,
  PhArrowUp,
  PhEye,
  PhEyeSlash,
  PhSignOut,
  PhSlidersHorizontal,
  PhTag,
  PhWarning,
  PhX,
} from '@phosphor-icons/vue'
import { createChart, type IChartApi, type ISeriesApi } from 'lightweight-charts'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { type PineCandle } from '@dachart/shared/pine-candle.interface.js'
import { type PineSeriesView } from '@dachart/shared/pine-series-view.interface.js'
import { useSettingsStore } from '../stores/settings-store'
import {
  applyChartTheme,
  CHART_FONT_FAMILY,
  CHART_FONT_SIZE_PX,
  chartThemeFor,
} from '../utils/chart/chart-theme'
import { LegendGestureTracker } from '../utils/chart/legend-gesture'
import { AxisChipsPrimitive } from '../pine/axis-chips-primitive.js'
import { type AxisChipsStore } from '../pine/axis-chips-store.interface.js'
import { PlotSeriesManager } from '../pine/plot-series-manager.js'
import { legendRightOffsetPx, stackMovesRightOffsetPx } from '../pine/legend-layout'
import {
  applyVisibleTimeRange,
  clampVisibleTimeRange,
  readVisibleTimeRange,
} from '../pine/pane-range'
import { SettledPaneRange } from '../pine/settled-pane-range.js'
import { type VisibleTimeRange } from '../pine/visible-time-range.interface.js'
import { type GraphicsItem } from '../pine/script-graphics'
import { type GraphicsStore } from '../pine/graphics-store.interface.js'
import { ScriptGraphicsPrimitive } from '../pine/script-graphics-primitive'
import type { SeriesScaleAssignment } from '../pine/series-scale-assignment.interface'
import type { StudyLegendValue } from '../pine/study-legend-value.interface'

interface Props {
  series: readonly PineSeriesView[]
  candles: readonly PineCandle[]
  /** Scale assignment per series: every plot attaches to the pane's
   * single scale. Keyed by the view object, as series ids repeat
   * across runs. */
  scaleAssignments?: ReadonlyMap<PineSeriesView, SeriesScaleAssignment> | undefined
  graphicsItems?: readonly GraphicsItem[] | undefined
  graphicsBarTimes?: readonly number[] | undefined
  height?: number | undefined
  /** Phone: the main chart's time axis governs the stack, so this
   * panel hides its own; the short panel also gets price-scale
   * margins so extreme-value labels stay inside its bounded height. */
  hideTimeAxis?: boolean | undefined
  /** Stack-move controls: undefined hides the arrows entirely. */
  moveUpEnabled?: boolean | undefined
  moveDownEnabled?: boolean | undefined
  /** Names this panel's controls when several panels are stacked. */
  instanceId?: string | undefined
  /** The study's name for the in-pane legend; undefined hides it. */
  title?: string | undefined
  /** The study's plot values for the in-pane legend. */
  legendValues?: readonly StudyLegendValue[] | undefined
  /** The run's first hard error, shown as the legend's error badge. */
  error?: string | undefined
  /** The study's eye state from its layout entry; the pane filters
   * hidden studies out of the stack, so this reads visible in
   * practice — the button below is what flips it. */
  hidden?: boolean | undefined
  /** Whether the markers toggle renders at all: only strategy
   * instances produce trade markers on the main chart. */
  showMarkersToggle?: boolean | undefined
  /** The instance's markers state from its layout entry; the pane
   * does the suppressing, this button only reports the flip. */
  markersHidden?: boolean | undefined
  /** Whether the long-exit-labels toggle renders at all: the same
   * strategy-only condition as the markers toggle beside it. */
  showLongExitLabelsToggle?: boolean | undefined
  /** The instance's long-exit-labels state from its layout entry;
   * the pane owns the default (off) and the write, this button only
   * reports the flip. */
  longExitLabelsShown?: boolean | undefined
}

const props = withDefaults(defineProps<Props>(), { height: 150 })

const { t } = useI18n()
const settings = useSettingsStore()

const emit = defineEmits<{
  rangeChange: [range: VisibleTimeRange | null]
  moveUp: []
  moveDown: []
  remove: []
  settings: []
  toggleHidden: []
  toggleMarkers: []
  toggleLongExitLabels: []
}>()

// The legend gesture model: a double tap or a long press on the
// panel opens the study's settings, a short tap never does -- the
// same tracker the main pane's legends use. Presses that start on
// one of the panel's buttons belong to that button.
const _gesture = new LegendGestureTracker(() => {
  emit('settings')
})

function gestureId(): string {
  return props.instanceId ?? 'sub'
}

function onGestureDown(event: PointerEvent): void {
  if (event.button !== 0) {
    return
  }
  if ((event.target as HTMLElement).closest('button')) {
    return
  }
  _gesture.pointerDown(gestureId(), event.clientX, event.clientY)
}

function onGestureMove(event: PointerEvent): void {
  _gesture.pointerMove(event.clientX, event.clientY)
}

function onGestureUp(): void {
  _gesture.pointerUp(gestureId())
}

function onGestureCancel(): void {
  _gesture.pointerCancel()
}

const container = ref<HTMLDivElement | undefined>(undefined)
const _axisWidth = ref(0)
const _leftAxisWidth = ref(0)

// One condition drives both the arrows and the legend's clearance,
// so the legend can never reserve room for arrows that are not
// there -- or forget the ones that are.
const _arrowsVisible = computed(
  () => props.moveUpEnabled !== undefined || props.moveDownEnabled !== undefined,
)
let _chart: IChartApi | undefined
let _manager: PlotSeriesManager | undefined
let _resizeObserver: ResizeObserver | undefined
const _graphicsStore: GraphicsStore = { items: [], barTimesSec: [] }
const _chipsStore: AxisChipsStore = { chips: [] }
let _bottomPrimitive: ScriptGraphicsPrimitive | undefined
let _topPrimitive: ScriptGraphicsPrimitive | undefined
let _chipsPrimitive: AxisChipsPrimitive | undefined
let _primitiveHost: ISeriesApi<'Line' | 'Histogram' | 'Candlestick'> | undefined

function syncPrimitiveHost(): void {
  const host = _manager?.firstRenderSeries()
  if (host === _primitiveHost) {
    _bottomPrimitive?.requestRedraw()
    _topPrimitive?.requestRedraw()
    _chipsPrimitive?.requestRedraw()
    return
  }
  if (_primitiveHost && _bottomPrimitive && _topPrimitive && _chipsPrimitive) {
    _primitiveHost.detachPrimitive(_bottomPrimitive)
    _primitiveHost.detachPrimitive(_topPrimitive)
    _primitiveHost.detachPrimitive(_chipsPrimitive)
  }
  _primitiveHost = host
  if (host && _bottomPrimitive && _topPrimitive && _chipsPrimitive) {
    host.attachPrimitive(_bottomPrimitive)
    host.attachPrimitive(_topPrimitive)
    host.attachPrimitive(_chipsPrimitive)
  }
}

// The window this pane last settled on, restored after every data
// apply: an unconditional scroll to real time here yanked the pane
// out of the stack's window on every study re-run and emitted a
// range change outside the parent's echo guard, which the parent
// then pushed into the main chart as user input (see pane-range.ts).
const _rangeAnchor = new SettledPaneRange()

// The window the parent last handed this pane, in the form the
// pane's own series can hold it (see clampVisibleTimeRange). The
// first window this pane shows is one it chose itself — its
// snapshot's real-time edge — and a handed window that reaches
// past the snapshot's end lands shifted onto the series; neither
// is user input, yet the parent applies this pane's reports to
// the main chart as if they were, so showing a study dragged the
// main chart to the sub-pane's window and rescaled it. Until the
// parent has given this pane a window, its range events therefore
// neither settle the anchor nor leave the pane, and afterwards
// it stays silent while it merely shows the handed window; the
// parent seeds a mounted pane with the main chart's window (and
// pushes it on every main-chart move), so the hold lasts a tick.
let _parentWindow: VisibleTimeRange | null = null

// True while a data apply is mid-flight. Applying data snaps the
// chart onto its series' tail until the restore at the end of the
// apply lands, and the chart reports that tail window as a range
// event from inside the apply; the report is an artefact of the
// rebuild, never a window the user chose, so it must not leave
// the pane (see the range subscription below).
let _applying = false

function applyAll(): void {
  if (!_manager || !_chart) {
    return
  }
  _applying = true
  const result = _manager.setSeries(props.series, props.candles, props.scaleAssignments)
  // The chart only shows the left axis while a series actually
  // uses it; a panel study's plots all sit on the pane's one scale.
  _chart.applyOptions({ leftPriceScale: { visible: result.scaleIds.has('left') } })
  _graphicsStore.items = [...(props.graphicsItems ?? []), ...result.markerLabels]
  _graphicsStore.barTimesSec = props.graphicsBarTimes ?? []
  _chipsStore.chips = result.axisChips
  syncPrimitiveHost()
  const settled = _rangeAnchor.settled()
  if (settled) {
    applyVisibleTimeRange(_chart.timeScale(), settled)
  }
  // No settled window yet: the pane keeps the chart's default
  // window until the parent hands it the stack's (it seeds a
  // mounted pane, and pushes on every main-chart move). Scrolling
  // to this pane's own real-time edge here instead would animate
  // it towards its snapshot's window, and the range events
  // trailing that animation outlive the parent's correction —
  // they dragged the main chart to the sub-pane's window and
  // rescaled it (see _parentWindow above).
  _applying = false
  syncAxisWidth()
}

// The move arrows park at the plot's top-right corner, so they need
// the price axis width to stay clear of the axis labels.
function syncAxisWidth(): void {
  if (!_chart) {
    return
  }
  _axisWidth.value = _chart.priceScale('right').width()
  _leftAxisWidth.value = _chart.priceScale('left').width()
}

// A handed window read back off the chart matches it to the
// second; anything wider apart is a window the user moved to.
function sameWindow(a: VisibleTimeRange, b: VisibleTimeRange): boolean {
  return Math.abs(a.from - b.from) <= 1 && Math.abs(a.to - b.to) <= 1
}

function applyRange(range: VisibleTimeRange | null): void {
  if (_chart && range) {
    const first = props.candles[0]
    const last = props.candles[props.candles.length - 1]
    _parentWindow =
      first && last ? clampVisibleTimeRange(range, first.time / 1000, last.time / 1000) : range
    _rangeAnchor.settle(range)
    applyVisibleTimeRange(_chart.timeScale(), range)
  }
}

// The library renders the screenshot itself (axes included) at the
// chart's own pixel ratio; the pane composites these per-chart
// canvases into the exported image.
function screenshotCanvas(): HTMLCanvasElement | null {
  return _chart ? _chart.takeScreenshot() : null
}

defineExpose({ applyRange, screenshotCanvas })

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
    // One shared time axis per stack: with the axis hidden, the main
    // chart's axis governs and the range sync keeps the panel aligned.
    timeScale: { timeVisible: true, secondsVisible: false, visible: !props.hideTimeAxis },
    // A short panel puts an oscillator's extreme values on its edges,
    // where their last-value labels would paint half outside the
    // widget; the margins keep the whole scale inside the height.
    ...(props.hideTimeAxis
      ? { rightPriceScale: { scaleMargins: { top: 0.15, bottom: 0.15 } } }
      : {}),
  })
  _manager = new PlotSeriesManager(_chart, () => undefined, { customAxisChips: true })
  _bottomPrimitive = new ScriptGraphicsPrimitive(_graphicsStore, 'bottom')
  _topPrimitive = new ScriptGraphicsPrimitive(_graphicsStore, 'top')
  _chipsPrimitive = new AxisChipsPrimitive(_chipsStore)
  _chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
    // The stack syncs in time, not bar indices (see pane-range.ts).
    const range = _chart ? readVisibleTimeRange(_chart.timeScale()) : null
    // The anchor deliberately does not settle here. Range events
    // arrive asynchronously and also fire for the window a data
    // apply snaps onto the series' tail while the chart is
    // momentarily without data — settling one of those would make
    // the next data apply restore it over the parent's window,
    // and the two charts would fight. A window this pane settles
    // on arrives through applyRange instead: the parent's sync
    // hands back every window the stack adopts, this pane's own
    // pans included (they reach the main chart first and return
    // through onMainRange). Until the parent has given this pane
    // a window, nothing is reported either (see _parentWindow).
    if (!_applying && _parentWindow && range && !sameWindow(range, _parentWindow)) {
      emit('rangeChange', range)
    }
  })
  applyAll()
  _resizeObserver = new ResizeObserver((entries) => {
    const entry = entries[0]
    if (entry && _chart) {
      _chart.resize(entry.contentRect.width, props.height)
      syncAxisWidth()
    }
  })
  _resizeObserver.observe(container.value)
})

watch(() => [props.series, props.candles, props.graphicsItems, props.scaleAssignments], applyAll, {
  deep: false,
})

// The chart widget is an external system the theme state syncs into;
// the studies' own plot colours come from their scripts and stay.
watch(
  () => settings.appTheme,
  (theme) => {
    if (_chart) {
      applyChartTheme(_chart, chartThemeFor(theme))
    }
  },
)

onUnmounted(() => {
  _gesture.dispose()
  _resizeObserver?.disconnect()
  if (_primitiveHost && _bottomPrimitive && _topPrimitive && _chipsPrimitive) {
    _primitiveHost.detachPrimitive(_bottomPrimitive)
    _primitiveHost.detachPrimitive(_topPrimitive)
    _primitiveHost.detachPrimitive(_chipsPrimitive)
  }
  _manager?.dispose()
  _chart?.remove()
  _chart = undefined
  _manager = undefined
  _primitiveHost = undefined
})
</script>

<template>
  <div
    class="sub-pane-wrap"
    :style="{ height: `${props.height}px` }"
    data-testid="sub-pane-chart"
    @pointerdown="onGestureDown"
    @pointermove="onGestureMove"
    @pointerup="onGestureUp"
    @pointercancel="onGestureCancel"
  >
    <div ref="container" class="sub-pane-chart" />
    <div
      v-if="props.title !== undefined"
      class="sub-pane-legend pointer-events-none absolute top-1 z-10 flex flex-wrap items-center gap-1 rounded bg-surface/85 px-1 py-0.5 text-caption text-muted select-none"
      :class="{ 'opacity-60': props.hidden }"
      :style="{
        right: `${legendRightOffsetPx(_axisWidth, _arrowsVisible)}px`,
        left: `${4 + _leftAxisWidth}px`,
      }"
      data-testid="study-legend-sub"
    >
      <span class="min-w-0 shrink truncate" :title="props.title">{{ props.title }}</span>
      <span class="sub-pane-legend-values">
        <span
          v-for="value in props.legendValues ?? []"
          :key="value.title"
          class="numeric shrink-0"
          :style="value.color ? { color: value.color } : undefined"
          :title="value.title"
        >
          {{ value.text }}
        </span>
      </span>
      <span
        v-if="props.error"
        class="flex shrink-0 items-center gap-1 text-danger"
        :title="props.error"
        :aria-label="t('chart.pane.studyError')"
      >
        <PhWarning :size="14" aria-hidden="true" />
        {{ t('chart.pane.studyError') }}
      </span>
      <button
        type="button"
        class="legend-btn pointer-events-auto"
        :data-testid="`study-visibility-sub-${props.instanceId ?? 'sub'}`"
        :aria-label="props.hidden ? t('chart.pane.showStudy') : t('chart.pane.hideStudy')"
        :aria-pressed="props.hidden === true"
        :title="props.hidden ? t('chart.pane.showStudy') : t('chart.pane.hideStudy')"
        @click="emit('toggleHidden')"
      >
        <PhEyeSlash v-if="props.hidden" :size="14" aria-hidden="true" />
        <PhEye v-else :size="14" aria-hidden="true" />
      </button>
      <button
        v-if="props.showMarkersToggle"
        type="button"
        class="legend-btn pointer-events-auto"
        :data-testid="`study-markers-sub-${props.instanceId ?? 'sub'}`"
        :aria-label="
          props.markersHidden ? t('chart.pane.showMarkers') : t('chart.pane.hideMarkers')
        "
        :aria-pressed="props.markersHidden === true"
        :title="props.markersHidden ? t('chart.pane.showMarkers') : t('chart.pane.hideMarkers')"
        @click="emit('toggleMarkers')"
      >
        <PhTag :size="14" aria-hidden="true" :class="{ 'opacity-40': props.markersHidden }" />
      </button>
      <button
        v-if="props.showLongExitLabelsToggle"
        type="button"
        class="legend-btn pointer-events-auto"
        :data-testid="`study-long-exit-labels-sub-${props.instanceId ?? 'sub'}`"
        :aria-label="
          props.longExitLabelsShown
            ? t('chart.pane.hideLongExitLabels')
            : t('chart.pane.showLongExitLabels')
        "
        :aria-pressed="props.longExitLabelsShown === true"
        :title="
          props.longExitLabelsShown
            ? t('chart.pane.hideLongExitLabels')
            : t('chart.pane.showLongExitLabels')
        "
        @click="emit('toggleLongExitLabels')"
      >
        <PhSignOut
          :size="14"
          aria-hidden="true"
          :class="{ 'opacity-40': !props.longExitLabelsShown }"
        />
      </button>
      <button
        type="button"
        class="legend-btn pointer-events-auto"
        :data-testid="`study-settings-sub-${props.instanceId ?? 'sub'}`"
        :aria-label="t('chart.pane.studySettings')"
        @click="emit('settings')"
      >
        <PhSlidersHorizontal :size="14" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="legend-btn pointer-events-auto"
        :data-testid="`study-remove-sub-${props.instanceId ?? 'sub'}`"
        :aria-label="t('chart.pane.removeStudy')"
        @click="emit('remove')"
      >
        <PhX :size="14" aria-hidden="true" />
      </button>
    </div>
    <div
      v-if="_arrowsVisible"
      class="stack-moves"
      :style="{ right: `${stackMovesRightOffsetPx(_axisWidth)}px` }"
    >
      <button
        type="button"
        class="stack-move-btn"
        :disabled="props.moveUpEnabled !== true"
        :data-testid="`stack-up-sub-${props.instanceId ?? 'sub'}`"
        :aria-label="t('chart.pane.moveIndicatorPaneUp')"
        @click="emit('moveUp')"
      >
        <PhArrowUp :size="16" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="stack-move-btn"
        :disabled="props.moveDownEnabled !== true"
        :data-testid="`stack-down-sub-${props.instanceId ?? 'sub'}`"
        :aria-label="t('chart.pane.moveIndicatorPaneDown')"
        @click="emit('moveDown')"
      >
        <PhArrowDown :size="16" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<style scoped>
/* The explicit height plus flex:none keep the panel at its bounded
   height inside the pane's flex column: the pane grows around it
   instead of the chart spilling past the pane's bottom edge. */
.sub-pane-wrap {
  position: relative;
  width: 100%;
  flex: none;
  overflow: hidden;
}

.sub-pane-chart {
  width: 100%;
  height: 100%;
}

/* Above the legend (z-10): where the legend ends beside the arrows,
   the arrows stay the topmost hit target. */
.stack-moves {
  position: absolute;
  top: 2px;
  z-index: 20;
  display: flex;
  gap: 4px;
}

/* The values give up their width before anything else may move: a
   study with many plots clips its excess values inside the legend
   instead of pushing the settings and remove buttons out of the
   legend's box and onto the stack-move arrows. The clip blends out
   at the right edge, so a value the box cannot fit fades where the
   buttons begin instead of ending mid-digit against them. */
.sub-pane-legend-values {
  display: flex;
  flex: 1 1 0%;
  min-width: 0;
  align-items: center;
  gap: 4px;
  overflow: hidden;
  mask-image: linear-gradient(to right, black calc(100% - 12px), transparent);
}

/* The visible chrome stays small and quiet like TradingView's; the
   touch target is generous only through invisible padding. */
.stack-move-btn {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: 1px solid var(--color-border);
  border-radius: 5px;
  background: color-mix(in srgb, var(--color-surface) 82%, transparent);
  color: var(--color-muted);
}

.stack-move-btn:disabled {
  opacity: 0.35;
}

/* The legend answers to long-press and double-tap gestures, so the
   OS text callout must never fight the press. */
.sub-pane-legend {
  -webkit-touch-callout: none;
}

/* The legend's buttons match the main pane's legend chrome: a small
   quiet glyph whose touch target grows through invisible padding. */
.legend-btn {
  position: relative;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 4px;
  color: var(--color-muted);
}

.legend-btn:hover {
  background: var(--color-surface-muted);
  color: var(--color-text);
}

@media (min-width: 769px) {
  /* Desktop reveals the arrows on pane hover, like TradingView;
     touch layouts cannot hover, so there they stay visible. */
  .stack-moves {
    opacity: 0;
  }

  .sub-pane-wrap:hover .stack-moves {
    opacity: 1;
  }
}

@media (max-width: 768px) {
  .stack-move-btn::after {
    content: '';
    position: absolute;
    inset: -11px -4px;
  }

  .legend-btn::after {
    content: '';
    position: absolute;
    inset: -12px -6px;
  }
}
</style>
