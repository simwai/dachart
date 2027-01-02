<script setup lang="ts">
import {
  PhArrowCounterClockwise,
  PhArrowDown,
  PhArrowUp,
  PhArrowsIn,
  PhArrowsOut,
  PhCamera,
  PhCaretDown,
  PhChartBar,
  PhCheck,
  PhClockCounterClockwise,
  PhCode,
  PhDownloadSimple,
  PhDotsThreeVertical,
  PhEye,
  PhEyeSlash,
  PhMagnifyingGlass,
  PhPencilSimple,
  PhSignOut,
  PhSlidersHorizontal,
  PhTag,
  PhWarning,
  PhX,
} from '@phosphor-icons/vue'

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { type SymbolHit } from '@dachart/shared/symbol-hit.interface.js'
import { sourceDisplayName, timeframeMs } from '@dachart/shared/candle-helpers.js'
import { isDelayedFeed } from '@dachart/shared/delayed-feed.js'
import {
  LEGACY_STUDY_ID,
  studiesOfPane,
  studiesWithoutInstance,
  type ChartType,
  type PaneState,
  type PaneStudyInstance,
} from '@dachart/shared/layout.js'
import { type PineCandle } from '@dachart/shared/pine-candle.interface.js'
import { type PineRunResult } from '@dachart/shared/pine-run-result.interface.js'
import { type PineSeriesView } from '@dachart/shared/pine-series-view.interface.js'
import { useLayoutMode } from '../composables/use-layout-mode'
import { LegendGestureTracker } from '../utils/chart/legend-gesture'
import type { AxisMenuRequest } from './candle-chart.vue'
import { useScaleSheet } from '../composables/use-scale-sheet'
import { usePaneScreenshot } from '../composables/use-pane-screenshot'
import { useStudySettings } from '../composables/use-study-settings'
import { hideDrawingsAfterCutoff } from '../pine/replay'
import { useDisplaySeries } from '../composables/use-display-series'
import { usePaneMenus } from '../composables/use-pane-menus'
import { runPaneStudies } from '../pine/run-pane-studies'
import { stackMovesRightOffsetPx } from '../pine/legend-layout'
import { isNearHistoryEdge } from '../pine/pane-range'
import { hasPlotCoverageGap } from '../pine/plot-coverage-gap'
import { type VisibleTimeRange } from '../pine/visible-time-range.interface.js'
import {
  strategyEntryKey,
  strategyLabelsSuppressed,
  withoutStrategyLabels,
} from '../pine/active-strategy'
import { buildGraphicsItems } from '../pine/script-graphics'
import { type GraphicsItem } from '../pine/graphics-item.type'
import { useStackLayout } from '../composables/use-stack-layout'
import { buildLegendValues, firstStudyError } from '../pine/study-legend'
import { type StudyLegendValue } from '../pine/study-legend-value.interface'
import { assignMainPaneScales, assignSubPaneScales, parseDeclaredScale } from '../pine/series-scale'
import { type SeriesScaleAssignment } from '../pine/series-scale-assignment.interface'
import { MAX_INDICATOR_PANES } from '../pine/build-sub-pane-stack'
import { tradeJumpRange, tradeJumpWindowMs } from '../pine/trade-jump'
import { buildTradeMarkers } from '../pine/trade-markers'
import {
  filterResultToWindow,
  resolveTesterWindow,
  testerDataBounds,
} from '@dachart/shared/tester-range.js'
import { useAuthStore } from '../stores/auth-store'
import { useDrawingStore } from '../stores/drawing-store'
import { useLayoutStore } from '../stores/layout-store'
import { useMarketStore } from '../stores/market-store'
import { usePineStore } from '../stores/pine-store'
import { useReplayStore } from '../stores/replay-store'
import AppButton from './app-button.vue'
import CandleChart, { type HoverBar } from './candle-chart.vue'
import DataWindow from './data-window.vue'
import DrawingStylePopover from './drawing-style-popover.vue'
import DrawingToolbar from './drawing-toolbar.vue'
import IndicatorsModal from './indicators-modal.vue'
import ReplayBar from './replay-bar.vue'
import ScriptInputs from './script-inputs.vue'
import SubPaneChart from './sub-pane-chart.vue'
import SymbolSearch from './symbol-search.vue'

interface Props {
  index: number
  pane: PaneState
  removable: boolean
  /** The layout's one active strategy (its tester entry key), as
   * resolved by the view from the same pick the Strategy Tester
   * follows: label-class rendering on this pane answers to it.
   * Absent in renders that never resolved a pick — nothing is
   * suppressed there. */
  activeStrategyKey?: string | undefined
  /** Whether the view's pane grid is fullscreen; the header's
   * fullscreen button (beside the screenshot button) shows the
   * state, the view owns the toggle itself. */
  isFullscreen?: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{
  activate: []
  editStudy: []
  toggleFullscreen: []
  openScripts: []
}>()

const { t } = useI18n()

const auth = useAuthStore()
const layout = useLayoutStore()
const market = useMarketStore()
const pine = usePineStore()
const drawing = useDrawingStore()
const replay = useReplayStore()

// In replay a drawing that starts past the cutoff would paint a
// price level from a moment the replay has not reached onto the
// visible chart, so it waits hidden until the cutoff passes it.
const _paneDrawings = computed(() => {
  const all = drawing.drawingsForPane(props.index)
  const cutoff = replay.cutoffMs
  return replay.active && cutoff !== undefined ? hideDrawingsAfterCutoff(all, cutoff) : all
})

const _searchOpen = ref(false)
const _indicatorsOpen = ref(false)

const {
  timeframeMenuOpen: _timeframeMenuOpen,
  timeframeNotice: _timeframeNotice,
  timeframeMenuEntries: _timeframeMenuEntries,
  timeframeMenuAnchor: _timeframeMenuAnchor,
  onTimeframeToggle,
  chartTypeOptions: _chartTypeOptions,
  activeChartType: _activeChartType,
  chartTypeMenuOpen: _chartTypeMenuOpen,
  chartTypeMenuAnchor: _chartTypeMenuAnchor,
  onChartTypeToggle,
  onChartTypeSelect,
  overflowMenuOpen: _overflowMenuOpen,
  overflowMenuAnchor: _overflowMenuAnchor,
  onOverflowToggle,
  onOverflowChartType,
  onOverflowReplay,
  onOverflowFullscreen,
  onOverflowScreenshot,
} = usePaneMenus({
  pane: () => props.pane,
  onChartType,
  onReplayToggle,
  onScreenshot,
  onToggleFullscreen: () => emit('toggleFullscreen'),
})
const _priceAxisWidth = ref(0)
const _hover = ref<HoverBar | undefined>(undefined)
const _mainChart = ref<InstanceType<typeof CandleChart> | undefined>(undefined)
const _subCharts = new Map<string, InstanceType<typeof SubPaneChart>>()
let _syncingRange = false

function bindSubChart(id: string, el: unknown): void {
  if (el !== null && typeof el === 'object' && 'applyRange' in el) {
    const chart = el as InstanceType<typeof SubPaneChart>
    _subCharts.set(id, chart)
    // A mounted sub-pane adopts the stack's window instead of
    // imposing its own: seed it with the main chart's window once
    // its chart exists (its mount completes in the same flush,
    // after this ref is set). Until a window lands, the sub-pane
    // holds its range emissions back, so the first window it chose
    // for itself never reaches the main chart (see sub-pane-chart).
    nextTick(() => {
      const range = _mainChart.value?.currentRange() ?? null
      if (range && _subCharts.get(id) === chart) {
        chart.applyRange(range)
      }
    })
  } else {
    _subCharts.delete(id)
  }
}

const {
  raw: _raw,
  renkoBoxDraft: _renkoBoxDraft,
  renkoBoxFocused: _renkoBoxFocused,
  display: _display,
  displayLive: _displayLive,
  seriesLoadState: _seriesLoadState,
  windowBar: _windowBar,
} = useDisplaySeries({ pane: () => props.pane, hover: _hover })

const { isPhone: _isPhone } = useLayoutMode()

onBeforeUnmount(() => {
  _legendGesture.dispose()
})

/** One study instance as the pane renders it: layout entry + its run. */
interface RenderedStudy {
  readonly study: PaneStudyInstance
  readonly result: PineRunResult
  readonly candles: readonly PineCandle[]
}

function instanceKey(study: PaneStudyInstance): string {
  return study.id ?? LEGACY_STUDY_ID
}

const _studies = computed(() => studiesOfPane(props.pane))

const _instances = computed<readonly RenderedStudy[]>(() =>
  _studies.value.flatMap((study) => {
    const applied = pine.appliedInstance(props.index, instanceKey(study))
    return applied ? [{ study, result: applied.result, candles: applied.candles }] : []
  }),
)

/**
 * The legend eye is the one visibility control (Simon's model,
 * 2026-12-30): an eye-hidden instance stays applied — its run,
 * settings and layout entry all survive — but it draws nothing:
 * no plots, no drawings, no markers, no sub-pane.
 */
function isEyeHidden(inst: RenderedStudy): boolean {
  return inst.study.hidden === true
}

/**
 * Label suppression is the second, narrower gate (Simon,
 * 2026-12-31): one strategy is active — the Strategy Tester's
 * pick, resolved by the view into the key this pane receives —
 * and a strategy that is not the active one keeps its plots but
 * draws no labels: no trade markers, no script labels, no legend
 * values, no last-value tags on the axis. Its legend row stays —
 * the row is the study's handle, not a label (Simon, 2027-01-02).
 * The eye still decides whether anything of an instance draws at
 * all; this gate only ever takes the labels off a strategy the
 * eye left visible.
 */
function labelsSuppressed(inst: RenderedStudy): boolean {
  return strategyLabelsSuppressed(
    strategyEntryKey(props.index, instanceKey(inst.study)),
    inst.result.meta?.kind,
    props.activeStrategyKey,
  )
}

const _visibleInstances = computed<readonly RenderedStudy[]>(() =>
  _instances.value.filter((inst) => !isEyeHidden(inst)),
)

// The eye writes straight into the layout entry: no re-run is
// needed because the pane rebuilds everything it draws from the
// instance on the next render, and the layout save carries the
// choice with it.
function onToggleStudyHidden(instanceId: string): void {
  layout.updatePane(props.index, {
    studies: _studies.value.map((entry) =>
      instanceKey(entry) === instanceId
        ? { ...entry, id: instanceId, hidden: entry.hidden !== true }
        : { ...entry },
    ),
  })
}

/**
 * Only strategy runs produce trade markers — the same condition
 * buildTradeMarkers itself applies — so only their legends carry
 * the markers toggle.
 */
function hasTradeMarkers(inst: RenderedStudy): boolean {
  return inst.result.meta?.kind === 'strategy'
}

function isMarkersHidden(inst: RenderedStudy): boolean {
  return inst.study.hideMarkers === true
}

// The markers toggle is display-only chrome next to the eye: the
// run, its plots and the tester's trade list are untouched, only
// the glyphs and tags on the main chart go. Like the eye it writes
// straight into the layout entry, so the choice persists with the
// instance and needs no re-run.
function onToggleStudyMarkers(instanceId: string): void {
  layout.updatePane(props.index, {
    studies: _studies.value.map((entry) =>
      instanceKey(entry) === instanceId
        ? { ...entry, id: instanceId, hideMarkers: entry.hideMarkers !== true }
        : { ...entry },
    ),
  })
}

function isExitLabelsShown(inst: RenderedStudy): boolean {
  // The family flag governs; the legacy per-side flag is the
  // fallback for layouts written before the family existed.
  return (inst.study.showAllExitLabels ?? inst.study.showLongExitLabels) === true
}

// The exit tags are the one tag family that starts off (Simon's
// call, 2026-12-31): they sit in a row along the bars and bury
// the plots on a busy chart. The toggle beside the markers
// toggle writes the opt-in straight into the layout entry, like
// its neighbours: the choice persists with the instance, needs
// no re-run, and brings the tags back exactly as they were. It
// governs the family — long and short alike — because a toggle
// that cleared only the long tags left the short ones standing
// as orphans (Simon, 2027-01-02).
function onToggleExitLabels(instanceId: string): void {
  layout.updatePane(props.index, {
    studies: _studies.value.map((entry) => {
      if (instanceKey(entry) !== instanceId) {
        return { ...entry }
      }
      // One write, one flag: the legacy per-side flag comes off
      // the entry, so the family flag is the single source the
      // next load reads.
      const { showLongExitLabels: _legacy, ...rest } = entry
      return {
        ...rest,
        id: instanceId,
        showAllExitLabels: !isExitLabelsShown({ study: entry } as RenderedStudy),
      }
    }),
  })
}

const _isRunningHere = computed(() => pine.status === 'running' && pine.resultPane === props.index)

function mainSeriesOf(inst: RenderedStudy) {
  return inst.result.series.filter((s) => s.pane === 'main')
}

function subSeriesOf(inst: RenderedStudy) {
  return inst.result.series.filter((s) => s.pane === 'sub')
}

function mainGraphicsOf(inst: RenderedStudy) {
  return buildGraphicsItems(
    inst.result.meta?.overlay ? inst.result.drawings : [],
    inst.result.fills,
    mainSeriesOf(inst),
    inst.candles,
  )
}

function subGraphicsOf(inst: RenderedStudy) {
  return buildGraphicsItems(
    inst.result.meta?.overlay ? [] : inst.result.drawings,
    inst.result.fills,
    subSeriesOf(inst),
    inst.candles,
  )
}

function hasSubContent(inst: RenderedStudy): boolean {
  return subSeriesOf(inst).length > 0 || subGraphicsOf(inst).items.length > 0
}

const _panelInstances = computed(() =>
  _visibleInstances.value.filter(
    (inst) => inst.result.meta?.overlay !== true && hasSubContent(inst),
  ),
)

const {
  sectionEl: _sectionEl,
  chartHeight: _chartHeight,
  stackKeys: _stackKeys,
  subStack: _subStack,
  stackIndexOf,
  moveStackKey,
  renderedStackKeys: _renderedStackKeys,
  admittedPanelInstances: _admittedPanelInstances,
  mainLegendInstances: _mainLegendInstances,
  hasSubPane: _hasSubPane,
  mainStackIndex: _mainStackIndex,
  fixedOrder: _fixedOrder,
  legendRight: _legendRight,
  workbenchStyle: _workbenchStyle,
  resizePairs: _resizePairs,
  dragUpper: _dragUpper,
  heightOf,
  pairShare,
  paneLabel,
  stackOrderOf,
  onResizePointerDown,
  onResizePointerMove,
  onResizePointerUp,
  onResizePointerCancel,
  onResizeKeydown,
  onResizeDblClick,
  onMainMoveUp,
  onMainMoveDown,
} = useStackLayout({
  pane: () => props.pane,
  paneIndex: props.index,
  panelInstances: _panelInstances,
  instances: _instances,
  instanceKey,
  isPhone: _isPhone,
  priceAxisWidth: _priceAxisWidth,
})

// The main legend the user sees: every instance the stack layout
// seats there, each with its own row. A label-suppressed strategy
// keeps its row too — the row is the study's only handle on the
// chart (eye, settings, remove live on it), so filtering it out
// made switching the active strategy in the tester read as the
// strategy disappearing from the chart altogether (Simon,
// 2027-01-02). Suppression still applies inside the row and on
// the chart: no legend values, no markers, no script labels, no
// last-value tags — the same rule the sub-pane chrome follows.
const _legendInstances = computed(() => _mainLegendInstances.value)

const { onScreenshot: _exportScreenshot } = usePaneScreenshot({
  pane: () => props.pane,
  renderedStackKeys: _renderedStackKeys,
  mainChart: _mainChart,
  subCharts: _subCharts,
})

// The header menus are wired before the stack exists, so the
// screenshot entry point stays a hoisted declaration that forwards
// to the composable once setup has run.
async function onScreenshot(): Promise<void> {
  return _exportScreenshot()
}

const _mainSeriesAll = computed(() =>
  _visibleInstances.value.flatMap((inst) => {
    const views = mainSeriesOf(inst)
    // A label-suppressed strategy keeps its line plots and loses
    // its marker shapes: a plotshape glyph and its text tag are
    // labels, not plots.
    return labelsSuppressed(inst)
      ? views.filter((view) => view.type !== 'marker' && view.type !== 'arrow')
      : views
  }),
)

// Scale assignments for the merged main chart, per study: the
// script's declared scale plus the magnitudes its plots take next to
// this pane's candles decide which plots share the price scale and
// which stay off its axis. Keyed by view object because series ids
// repeat across the merged runs.
const _mainScaleAssignments = computed<ReadonlyMap<PineSeriesView, SeriesScaleAssignment>>(() => {
  const merged = new Map<PineSeriesView, SeriesScaleAssignment>()
  for (const inst of _visibleInstances.value) {
    const views = mainSeriesOf(inst)
    const byId = assignMainPaneScales(views, inst.candles, {
      declaredScale: parseDeclaredScale(inst.study.source),
      side: _scaleSettings.value.side,
    })
    for (const view of views) {
      const assignment = byId.get(view.id)
      if (assignment) {
        // A label-suppressed strategy's plots draw without their
        // last-value tags: the tags are labels on the price axis.
        merged.set(
          view,
          labelsSuppressed(inst) ? { ...assignment, lastValueVisible: false } : assignment,
        )
      }
    }
  }
  return merged
})

function subScaleAssignmentsOf(
  inst: RenderedStudy,
): ReadonlyMap<PineSeriesView, SeriesScaleAssignment> {
  const views = subSeriesOf(inst)
  const byId = assignSubPaneScales(views)
  const byView = new Map<PineSeriesView, SeriesScaleAssignment>()
  const suppressed = labelsSuppressed(inst)
  for (const view of views) {
    const assignment = byId.get(view.id)
    if (assignment) {
      byView.set(view, suppressed ? { ...assignment, lastValueVisible: false } : assignment)
    }
  }
  return byView
}

const _mainGraphicsItems = computed(() =>
  _visibleInstances.value.flatMap((inst) => {
    const items = mainGraphicsOf(inst).items
    return labelsSuppressed(inst) ? withoutStrategyLabels(items) : items
  }),
)

// All instances ran on this pane's candles, so the first instance's
// bars are the shared time axis for the merged main-chart graphics.
const _plotCandles = computed(() => _instances.value[0]?.candles ?? [])

// The candles of the run that produced each main-chart series, keyed
// by the view object like the scale assignments. Instances applied at
// different history depths hold different candle arrays; a series
// aligned through the first instance's array lands its plots and
// labels on the wrong bars, so the manager aligns each view to its
// own run's candles.
const _mainPlotCandles = computed<ReadonlyMap<PineSeriesView, readonly PineCandle[]>>(() => {
  const merged = new Map<PineSeriesView, readonly PineCandle[]>()
  for (const inst of _visibleInstances.value) {
    for (const view of mainSeriesOf(inst)) {
      merged.set(view, inst.candles)
    }
  }
  return merged
})
const _barTimes = computed(() => _plotCandles.value.map((candle) => candle.time / 1000))

function barTimesOf(inst: RenderedStudy): readonly number[] {
  return inst.candles.map((candle) => candle.time / 1000)
}

// TradingView removes a study directly, no confirmation; the removal
// is a layout change like any other and persists with it.
function onRemoveStudy(instanceId: string): void {
  pine.removeAppliedInstance(props.index, instanceId)
  layout.updatePane(props.index, {
    studies: studiesWithoutInstance(_studies.value, instanceId),
    stackOrder: props.pane.stackOrder?.filter((key) => key !== instanceId),
  })
}

// The phone strip is one row by default; the drawing tools get their
// own second row while the drawing section is active (a tool chosen
// or the group opened by hand), so the main row never has to carry
// them. Desktop keeps the tools in the workbench rail instead.
const _drawRowOpen = ref(false)

const _showDrawRow = computed(
  () => _isPhone.value && (_drawRowOpen.value || drawing.tool !== 'cursor'),
)

const {
  settingsOpen: _settingsOpen,
  settingsStudy: _settingsStudy,
  openStudySettings,
  onEditStudyInEditor,
  onStudyInputChange,
  resetStudyInputsToDefaults,
  optimiserActive: _settingsOptimiserActive,
  paramSetSignedIn: _paramSetSignedIn,
  paramSetLoadAvailable: _paramSetLoadAvailable,
  loadLastOptimisation,
  appliedParamSetLabel: _appliedParamSetLabel,
  appliedParamSetWarning: _appliedParamSetWarning,
  appliedParamSetModified: _appliedParamSetModified,
} = useStudySettings({
  pane: () => props.pane,
  paneIndex: props.index,
  studies: _studies,
  instanceKey,
  onEditStudy: () => emit('editStudy'),
})

// removal path or a second inputs editor.

// The phone menu's study list drives removal and settings through
// the pane that owns them: the applied results and the settings
// sheet live here, so the menu calls in instead of growing a second
defineExpose({
  removeStudy: onRemoveStudy,
  openStudySettings,
  jumpToTrade,
})

// Legend studies are reached through their legend on every layout:
// the legend is an overlay study's only chrome, so it stays visible
// on the phone too, with the settings and remove buttons beside the
// name. The name itself follows the legend gesture model (a double
// tap or a long press opens the settings, a short tap never does);
// the buttons keep their own direct taps. One shared tracker serves
// every legend, and presses name their instance to it.
const _legendGesture = new LegendGestureTracker((instanceId) => {
  void openStudySettings(instanceId)
})

function onLegendPressDown(event: PointerEvent, instanceId: string): void {
  if (event.button !== 0) {
    return
  }
  _legendGesture.pointerDown(instanceId, event.clientX, event.clientY)
}

function onLegendPressMove(event: PointerEvent): void {
  _legendGesture.pointerMove(event.clientX, event.clientY)
}

function onLegendPressUp(instanceId: string): void {
  _legendGesture.pointerUp(instanceId)
}

function onLegendPressCancel(): void {
  _legendGesture.pointerCancel()
}

const {
  scaleModes: SCALE_MODES,
  scaleSettings: _scaleSettings,
  updateScale,
  scaleSheetOpen: _scaleSheetOpen,
  onOpenScaleSheet,
  lastValueOptions: LAST_VALUE_OPTIONS,
  highLowOptions: HIGH_LOW_OPTIONS,
  dateFormatOptions: DATE_FORMAT_OPTIONS,
  timeFormatOptions: TIME_FORMAT_OPTIONS,
  onSheetSide,
  onSheetLastValue,
  onSheetHighLow,
  onSheetDateFormat,
  onSheetTimeFormat,
  onSheetCountdown,
  onSheetWeekday,
} = useScaleSheet({
  pane: () => props.pane,
  paneIndex: props.index,
  clearAxisMenu: () => {
    _axisMenu.value = undefined
  },
})
const _axisMenu = ref<AxisMenuRequest | undefined>(undefined)

const _axisMenuStyle = computed(() => {
  const menu = _axisMenu.value
  if (!menu || _isPhone.value) {
    return {}
  }
  // Keep the desktop context menu inside the viewport.
  return {
    left: `${Math.max(4, Math.min(menu.x, window.innerWidth - 248))}px`,
    top: `${Math.max(4, Math.min(menu.y, window.innerHeight - 340))}px`,
  }
})

function onAxisMenu(request: AxisMenuRequest): void {
  _axisMenu.value = request
}

function onAxisResetView(): void {
  _mainChart.value?.resetView()
  _axisMenu.value = undefined
}

function onAxisGoToLatest(): void {
  _mainChart.value?.goToLatest()
  _axisMenu.value = undefined
}

const _debugTimeMs = computed<number | undefined>(() => {
  const halt = pine.debugHalt
  if (!halt || pine.debugPane !== props.index || pine.debugStatus !== 'halted') {
    return undefined
  }
  return pine.debugCandles[halt.bar]?.time
})

// The chart shows what the tester measured: an instance whose
// tester range is narrower than the full history contributes only
// the markers of trades entered inside that window.
const _tradeMarkers = computed(() =>
  _visibleInstances.value.flatMap((inst) => {
    if (isMarkersHidden(inst)) {
      return []
    }
    if (labelsSuppressed(inst)) {
      return []
    }
    const resolution = resolveTesterWindow(inst.study.testerRange, testerDataBounds(inst.candles))
    const ranged =
      resolution.status === 'ok'
        ? filterResultToWindow(inst.result, resolution.window)
        : inst.result
    return buildTradeMarkers(ranged, {
      candles: inst.candles,
      showAllExitLabels: isExitLabelsShown(inst),
    })
  }),
)

// A legend shows the values of the plots that belong to its own
// surface: overlay studies plot on the main chart, panel studies in
// their sub-pane -- including the past-cap ones, whose legend sits on
// the main chart because they have no sub-pane to sit in.
function legendValuesOf(inst: RenderedStudy): readonly StudyLegendValue[] {
  return buildLegendValues(inst.result.meta?.overlay ? mainSeriesOf(inst) : subSeriesOf(inst))
}

// A label-suppressed strategy's main-pane legend row stays (it is
// the study's handle: eye, settings, remove) but shows no legend
// values — the main-pane twin of the sub-pane rule below.
function mainLegendValuesOf(inst: RenderedStudy): readonly StudyLegendValue[] {
  return labelsSuppressed(inst) ? [] : legendValuesOf(inst)
}

// A label-suppressed strategy's sub-pane keeps its pane chrome
// (the title carries its settings and remove controls) but shows
// no legend values and no script labels inside the pane.
function subLegendValuesOf(inst: RenderedStudy): readonly StudyLegendValue[] {
  return labelsSuppressed(inst) ? [] : legendValuesOf(inst)
}

function subGraphicsItemsOf(inst: RenderedStudy): readonly GraphicsItem[] {
  const items = subGraphicsOf(inst).items
  return labelsSuppressed(inst) ? withoutStrategyLabels(items) : items
}

// The sub-pane's series follow the main chart's rule: a
// label-suppressed strategy keeps its line plots there and loses
// its marker shapes.
function subSeriesViewsOf(inst: RenderedStudy): readonly PineSeriesView[] {
  const views = subSeriesOf(inst)
  return labelsSuppressed(inst)
    ? views.filter((view) => view.type !== 'marker' && view.type !== 'arrow')
    : views
}

function errorOf(inst: RenderedStudy): string | undefined {
  return firstStudyError(inst.result)
}

// Fewer loaded bars than this off-screen to the left means the user
// is reading the start of the loaded history: page in older bars.
const BACKFILL_EDGE_BARS = 100

function onMainRange(range: VisibleTimeRange | null): void {
  if (range && isNearHistoryEdge(range, _display.value, BACKFILL_EDGE_BARS)) {
    void market.loadOlderSeries(auth.accessToken, props.pane)
  }
  if (_syncingRange) {
    return
  }
  _syncingRange = true
  for (const chart of _subCharts.values()) {
    chart.applyRange(range)
  }
  _syncingRange = false
}

function onSubRange(sourceId: string, range: VisibleTimeRange | null): void {
  if (_syncingRange) {
    return
  }
  _syncingRange = true
  _mainChart.value?.applyRange(range)
  for (const [id, chart] of _subCharts) {
    if (id !== sourceId) {
      chart.applyRange(range)
    }
  }
  _syncingRange = false
}

/**
 * The trade the last tester jump named. Its markers place and
 * paint with priority in the chart, so the jump's landing point
 * carries its entry and exit tags even in a dense cluster.
 */
const _focusedTrade = ref<{ entryTimeMs: number; exitTimeMs: number } | undefined>(undefined)

/**
 * A tester trade jump lands here: the pane pages its own series
 * back until the trade's window is covered — the tester's run may
 * rest on its full-history load, far deeper than the chart's
 * preload — then applies the framed range to the main chart;
 * onMainRange carries it to the sub-panes like any other range
 * change. Pages arrive a thousand bars at a time and the store
 * stops at the series cap, so the loop also ends the moment a
 * page adds nothing. Paging extends the candles, never the
 * results, so a trade no applied result holds gets a re-run over
 * the deeper series first (see below).
 */
async function jumpToTrade(entryTimeMs: number, exitTimeMs: number): Promise<void> {
  const barMs = timeframeMs(props.pane.timeframe)
  if (barMs === undefined) {
    return
  }
  const trade = { entryTimeMs, exitTimeMs }
  _focusedTrade.value = trade
  const window = tradeJumpWindowMs(trade, barMs)
  if (window === null) {
    return
  }
  for (let page = 0; page < 30; page++) {
    const first = _raw.value[0]
    if (first === undefined || first.timeMs <= window.fromMs) {
      break
    }
    await market.loadOlderSeries(auth.accessToken, props.pane)
    const paged = _raw.value[0]
    if (paged === undefined || paged.timeMs >= first.timeMs) {
      break
    }
  }
  // The applied results were computed over the series as it stood
  // when they were made; a trade the tester found in its deeper
  // history can sit outside every one of them, and the framed
  // window would land on bare candles — no plots, no markers, no
  // labels. When no applied result holds the trade, re-run the
  // pane's studies over the now-deeper series before framing, so
  // the landing point carries its markers like any in-coverage
  // jump. In-coverage jumps skip the re-run and stay instant.
  const covered = _instances.value.some((inst) =>
    inst.result.trades.some((t) => t.entryTimeMs === entryTimeMs),
  )
  if (!covered && _instances.value.length > 0) {
    await runPaneStudies(
      props.index,
      props.pane,
      auth.accessToken,
      replay.active ? replay.cutoffMs : undefined,
    )
  }
  const range = tradeJumpRange(trade, _raw.value, barMs)
  if (range) {
    _mainChart.value?.applyRange(range)
  }
}

function _load(): void {
  void market.loadSeries(auth.accessToken, props.pane)
}

// A Renko pane on a coarser timeframe needs its 1m base series
// loaded even though nothing else in the pane asks for it.
watch(
  () =>
    [props.pane.chartType, props.pane.timeframe, props.pane.symbolId, props.pane.source] as const,
  ([type, timeframe]) => {
    if (type === 'renko' && timeframe !== '1m' && props.pane.source !== 'yahoo') {
      void market.loadSeries(auth.accessToken, { ...props.pane, timeframe: '1m' })
    }
  },
  { immediate: true },
)

// The brick series is far shorter than the candle series it replaces,
// so the preserved visible range would sit past the bricks' end and
// show only the last one or two: entering Renko (or pinning a new
// box, which rescales every brick) refits the whole brick series.
watch(
  () => [props.pane.chartType, props.pane.renkoBoxSize] as const,
  ([type]) => {
    if (type === 'renko') {
      void nextTick(() => _mainChart.value?.resetView())
    }
  },
)

onMounted(_load)

// Applied results are computed from one symbol and timeframe: when
// either changes, the old results would keep rendering against the
// new candles (their bar times belong to the old series), so they are
// dropped first and the pane's studies re-run on the new series.
// The pane object is replaced on every layout write, so a watcher
// source that allocates (an array of the three fields) fires on
// writes that change none of them — a tester range or walk-forward
// config write-back then cleared the pane's applied studies and
// re-ran them, unmounting the bottom panel mid-flow. The identity is
// one string, so the watch fires only when a field actually changes.
const _seriesIdentity = computed(() =>
  JSON.stringify([props.pane.symbolId, props.pane.source, props.pane.timeframe]),
)

watch(_seriesIdentity, () => {
  _load()
  if (_studies.value.length > 0) {
    pine.clearAppliedFor(props.index)
    void runPaneStudies(
      props.index,
      props.pane,
      auth.accessToken,
      replay.active ? replay.cutoffMs : undefined,
    )
  }
})

let _backfillRerunTimer: ReturnType<typeof setTimeout> | undefined

// A backfill page extends the series at its head, but an applied
// study's run was computed over the series as it stood when the run
// happened: its plots stop at its run's first bar while the candles
// run on, so the older history the user just paged in shows bare
// candles. When the loaded start moves back past an applied run's
// first bar, re-run the pane's studies over the deeper series.
// Pages land in bursts while the user scrolls, so the re-run is
// debounced like the replay re-runs; the runner's generation guard
// collapses any pass this overtakes. Replay stays out of it — its
// runs end at the cutoff and its own machinery re-runs them.
watch(
  () => _raw.value[0]?.timeMs,
  (firstMs) => {
    if (firstMs === undefined || replay.active || _studies.value.length === 0) {
      return
    }
    const starts = _instances.value.map((inst) => inst.candles[0]?.time)
    if (!hasPlotCoverageGap(starts, firstMs)) {
      return
    }
    if (_backfillRerunTimer) {
      clearTimeout(_backfillRerunTimer)
    }
    _backfillRerunTimer = setTimeout(() => {
      _backfillRerunTimer = undefined
      void runPaneStudies(props.index, props.pane, auth.accessToken, undefined)
    }, 150)
  },
)

function onTimeframeSelect(timeframe: string): void {
  _timeframeMenuOpen.value = false
  _timeframeNotice.value = undefined
  layout.updatePane(props.index, { timeframe })
}

function onTimeframeUnavailable(timeframe: string): void {
  _timeframeMenuOpen.value = false
  _timeframeNotice.value = t('chart.pane.stockTimeframeUnavailable', { timeframe })
}

function onChartType(chartType: ChartType): void {
  layout.updatePane(props.index, { chartType })
}

let _renkoBoxCommitTimer: ReturnType<typeof setTimeout> | undefined

function onRenkoBoxChange(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(value) && value > 0) {
    layout.updatePane(props.index, { renkoBoxSize: value })
  }
}

// The pane re-renders on live ticks, which can restore a controlled
// input's DOM value before its change event ever fires; committing
// the typed value on a short debounce from the input events
// themselves makes the pin land regardless.
function onRenkoBoxInput(event: Event): void {
  const raw = (event.target as HTMLInputElement).value
  if (_renkoBoxCommitTimer) {
    clearTimeout(_renkoBoxCommitTimer)
  }
  _renkoBoxCommitTimer = setTimeout(() => {
    const value = Number(raw)
    if (Number.isFinite(value) && value > 0) {
      layout.updatePane(props.index, { renkoBoxSize: value })
    }
  }, 600)
}

function onSelectSymbol(hit: SymbolHit): void {
  _searchOpen.value = false
  _timeframeNotice.value = undefined
  layout.updatePane(props.index, { symbolId: hit.symbolId, source: hit.source })
}

// The overflow menu's replay row walks the replay states for this
// pane: from off it arms the pick here, a second pick while picking
// here cancels, and while a replay runs it is the exit — the control
// bar carries the same exit, this one is for the hand in the menu.
function onReplayToggle(): void {
  if (replay.active) {
    replay.exit()
  } else if (replay.picking && replay.paneIndex === props.index) {
    replay.cancelPick()
  } else {
    replay.armPick(props.index)
  }
}

const _replayArmedHere = computed(
  () =>
    (replay.picking && replay.paneIndex === props.index) ||
    (replay.active && replay.paneIndex === props.index),
)

function onBarPick(timeMs: number): void {
  replay.startAt(timeMs, props.index)
}

// The modal's "open in editor" hands over to the script surface: the
// modal closes (its own close emit follows this one) and the view
// opens the Pine editor with the picked script already loaded.
function onIndicatorsOpenEditor(): void {
  _indicatorsOpen.value = false
  emit('openScripts')
}
</script>

<template>
  <section
    ref="_sectionEl"
    class="chart-pane flex w-full min-w-0 flex-col gap-0.5 min-[769px]:border-b min-[769px]:border-border"
    :data-testid="`chart-pane-${props.index}`"
    @click="emit('activate')"
  >
    <header
      class="pane-header flex min-w-0 items-center gap-1 px-1.5"
      :class="{
        'max-[768px]:flex-wrap': isDelayedFeed(props.pane.source, props.pane.symbolId),
      }"
      :style="{ order: _fixedOrder.header }"
    >
      <slot name="header-lead" />
      <div class="relative min-w-0">
        <AppButton
          class="pane-symbol-button max-w-full max-[768px]:hidden"
          :icon="PhMagnifyingGlass"
          :label="props.pane.symbolId"
          :tooltip="t('chart.pane.changeSymbol', { source: sourceDisplayName(props.pane.source) })"
          testid="pane-symbol"
          @click="_searchOpen = !_searchOpen"
        />
        <!-- The phone strip names the symbol itself: the pane tab row
             that used to carry the name is gone (Variant B), so the
             button is the symbol's text with a chevron, styled like
             the timeframe pill beside it. -->
        <button
          v-if="_isPhone"
          type="button"
          class="flex h-9 shrink-0 items-center gap-1 rounded-md border border-border bg-surface-muted px-2 text-body font-medium whitespace-nowrap text-fg"
          data-testid="pane-symbol-phone"
          :aria-label="
            t('chart.pane.changeSymbol', { source: sourceDisplayName(props.pane.source) })
          "
          aria-haspopup="dialog"
          :aria-expanded="_searchOpen"
          @click="_searchOpen = !_searchOpen"
        >
          <span class="max-w-28 truncate">{{ props.pane.symbolId }}</span>
          <PhCaretDown :size="14" aria-hidden="true" />
        </button>
        <SymbolSearch
          v-if="_searchOpen"
          :preferred-source="props.pane.source"
          @select="onSelectSymbol"
          @close="_searchOpen = false"
        />
      </div>
      <!-- A delayed feed must say so where the symbol is named: the
           last bar of a delayed future otherwise reads as live. -->
      <span
        v-if="isDelayedFeed(props.pane.source, props.pane.symbolId)"
        class="shrink-0 rounded border border-border bg-surface-muted px-1.5 py-0.5 text-caption whitespace-nowrap text-muted max-[768px]:order-last"
        data-testid="pane-delayed-badge"
      >
        {{ t('chart.pane.delayedBadge') }}
      </span>
      <button
        type="button"
        class="flex h-9 shrink-0 items-center gap-1 rounded-md border border-border bg-surface-muted px-2 text-body whitespace-nowrap text-fg min-[769px]:h-11 min-[1101px]:h-7"
        data-testid="pane-timeframe"
        :aria-label="t('chart.pane.timeframe')"
        aria-haspopup="listbox"
        :aria-expanded="_timeframeMenuOpen"
        @click="onTimeframeToggle"
      >
        <span>{{ props.pane.timeframe }}</span>
        <PhCaretDown :size="14" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="flex h-9 shrink-0 items-center gap-1 rounded-md border border-border bg-surface-muted px-2 text-body whitespace-nowrap text-fg max-[768px]:hidden min-[769px]:h-11 min-[1101px]:h-7"
        data-testid="pane-chart-type"
        :aria-label="t('chart.pane.chartType')"
        aria-haspopup="listbox"
        :aria-expanded="_chartTypeMenuOpen"
        @click="onChartTypeToggle"
      >
        <component :is="_activeChartType.icon" :size="14" aria-hidden="true" />
        <span>{{ t(_activeChartType.labelKey) }}</span>
        <PhCaretDown :size="14" aria-hidden="true" />
      </button>
      <AppButton
        class="pane-indicators-button max-[768px]:hidden"
        :icon="PhChartBar"
        :label="t('chart.pane.indicators')"
        :tooltip="t('chart.pane.indicators')"
        testid="pane-indicators-desktop"
        @click="_indicatorsOpen = true"
      />
      <span class="flex-1" />
      <!-- The indicators button is the phone strip's accent control:
           it opens the Indicators modal, where scripts are picked
           and added to the chart. -->
      <button
        v-if="_isPhone"
        type="button"
        class="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface-muted text-accent"
        data-testid="pane-indicators"
        :aria-label="t('chart.pane.indicators')"
        :title="t('chart.pane.indicators')"
        @click="_indicatorsOpen = true"
      >
        <PhChartBar :size="18" aria-hidden="true" />
      </button>
      <AppButton
        v-if="_isPhone"
        :icon="PhPencilSimple"
        :tooltip="t('tools.drawing.toolbar')"
        :active="_showDrawRow"
        variant="ghost"
        testid="draw-group-toggle"
        @click="_drawRowOpen = !_drawRowOpen"
      />
      <AppButton
        class="max-[768px]:hidden"
        :icon="PhCamera"
        :tooltip="t('chart.pane.saveChartImage')"
        variant="ghost"
        testid="pane-screenshot"
        @click="onScreenshot"
      />
      <AppButton
        class="max-[768px]:hidden"
        :icon="props.isFullscreen ? PhArrowsIn : PhArrowsOut"
        :tooltip="t(props.isFullscreen ? 'chart.fullscreen.exit' : 'chart.fullscreen.enter')"
        variant="ghost"
        testid="pane-fullscreen"
        @click="emit('toggleFullscreen')"
      />
      <!-- The desktop header opens the same overflow menu as the
           phone strip: bar replay lives in that menu on both, so the
           desktop strip needs its own trigger for it. A plain button
           because the menu anchors to the click's target rect, which
           AppButton's payload-free click emit cannot carry. -->
      <button
        type="button"
        class="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-muted hover:text-fg max-[768px]:hidden min-[769px]:h-11 min-[1101px]:h-7 min-[1101px]:w-7"
        data-testid="pane-overflow-desktop"
        :aria-label="t('chart.pane.moreActions')"
        :title="t('chart.pane.moreActions')"
        aria-haspopup="menu"
        :aria-expanded="_overflowMenuOpen"
        @click="onOverflowToggle"
      >
        <PhDotsThreeVertical :size="16" aria-hidden="true" />
      </button>
      <button
        v-if="_isPhone"
        type="button"
        class="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface-muted text-fg"
        data-testid="pane-overflow"
        :aria-label="t('chart.pane.moreActions')"
        :title="t('chart.pane.moreActions')"
        aria-haspopup="menu"
        :aria-expanded="_overflowMenuOpen"
        @click="onOverflowToggle"
      >
        <PhDotsThreeVertical :size="18" aria-hidden="true" />
      </button>
      <AppButton
        v-if="props.removable"
        class="max-[768px]:hidden"
        :icon="PhX"
        :tooltip="t('chart.pane.removePane')"
        variant="ghost"
        testid="pane-remove"
        @click="layout.removePane(props.index)"
      />
    </header>
    <IndicatorsModal
      v-if="_indicatorsOpen"
      :pane-index="props.index"
      @close="_indicatorsOpen = false"
      @open-editor="onIndicatorsOpenEditor"
    />
    <div
      v-if="_showDrawRow"
      class="pane-draw-row px-1.5"
      :style="{ order: 2 }"
      data-testid="pane-draw-row"
    >
      <DrawingToolbar :pane-index="props.index" />
    </div>
    <div class="pane-stack-body" :style="{ order: 3 }">
      <DrawingToolbar v-if="!_isPhone" class="pane-stack-rail" :pane-index="props.index" />
      <div class="pane-stack-column">
        <div class="chart-workbench flex min-w-0 gap-1" :style="_workbenchStyle">
          <div class="chart-stage relative min-w-0 flex-1 overflow-hidden">
            <div
              class="pointer-events-none absolute top-1 left-1 z-10 flex max-h-[calc(100%-0.5rem)] flex-col items-start gap-0.5 overflow-hidden"
              :style="{ right: `${_legendRight}px` }"
            >
              <DataWindow
                class="max-w-full overflow-hidden rounded bg-surface/85 px-1 py-0.5"
                :bar="_windowBar"
                :load-state="_seriesLoadState"
              />
              <div
                v-for="inst in _legendInstances"
                :key="instanceKey(inst.study)"
                class="study-legend-row flex w-full flex-wrap items-center gap-1 rounded bg-surface/85 px-1 py-0.5 text-caption text-muted select-none"
                :class="{ 'opacity-60': isEyeHidden(inst) }"
                data-testid="study-legend-main"
              >
                <span
                  class="pointer-events-auto min-w-0 shrink cursor-pointer truncate"
                  :title="inst.result.meta?.title ?? inst.study.name"
                  :data-testid="`study-legend-name-${instanceKey(inst.study)}`"
                  @pointerdown="onLegendPressDown($event, instanceKey(inst.study))"
                  @pointermove="onLegendPressMove"
                  @pointerup="onLegendPressUp(instanceKey(inst.study))"
                  @pointercancel="onLegendPressCancel"
                >
                  {{ inst.result.meta?.title ?? inst.study.name }}
                </span>
                <span
                  class="study-legend-values flex min-w-0 flex-1 items-center gap-1 overflow-hidden"
                >
                  <span
                    v-for="value in mainLegendValuesOf(inst)"
                    :key="value.title"
                    class="numeric shrink-0"
                    :style="value.color ? { color: value.color } : undefined"
                    :title="value.title"
                  >
                    {{ value.text }}
                  </span>
                </span>
                <span
                  v-if="errorOf(inst)"
                  class="flex shrink-0 items-center gap-1 text-danger"
                  :title="errorOf(inst)"
                  :aria-label="t('chart.pane.studyError')"
                >
                  <PhWarning :size="14" aria-hidden="true" />
                  {{ t('chart.pane.studyError') }}
                </span>
                <span v-if="_isRunningHere" class="shrink-0">{{ t('chart.pane.running') }}</span>
                <button
                  type="button"
                  class="study-visibility-btn pointer-events-auto shrink-0"
                  :data-testid="`study-visibility-main-${instanceKey(inst.study)}`"
                  :aria-label="
                    isEyeHidden(inst) ? t('chart.pane.showStudy') : t('chart.pane.hideStudy')
                  "
                  :aria-pressed="isEyeHidden(inst)"
                  :title="isEyeHidden(inst) ? t('chart.pane.showStudy') : t('chart.pane.hideStudy')"
                  @click="onToggleStudyHidden(instanceKey(inst.study))"
                >
                  <PhEyeSlash v-if="isEyeHidden(inst)" :size="14" aria-hidden="true" />
                  <PhEye v-else :size="14" aria-hidden="true" />
                </button>
                <button
                  v-if="hasTradeMarkers(inst)"
                  type="button"
                  class="study-markers-btn pointer-events-auto shrink-0"
                  :data-testid="`study-markers-main-${instanceKey(inst.study)}`"
                  :aria-label="
                    isMarkersHidden(inst)
                      ? t('chart.pane.showMarkers')
                      : t('chart.pane.hideMarkers')
                  "
                  :aria-pressed="isMarkersHidden(inst)"
                  :title="
                    isMarkersHidden(inst)
                      ? t('chart.pane.showMarkers')
                      : t('chart.pane.hideMarkers')
                  "
                  @click="onToggleStudyMarkers(instanceKey(inst.study))"
                >
                  <PhTag
                    :size="14"
                    aria-hidden="true"
                    :class="{ 'opacity-40': isMarkersHidden(inst) }"
                  />
                </button>
                <button
                  v-if="hasTradeMarkers(inst)"
                  type="button"
                  class="study-long-exit-labels-btn pointer-events-auto shrink-0"
                  :data-testid="`study-long-exit-labels-main-${instanceKey(inst.study)}`"
                  :aria-label="
                    isExitLabelsShown(inst)
                      ? t('chart.pane.hideAllExitLabels')
                      : t('chart.pane.showAllExitLabels')
                  "
                  :aria-pressed="isExitLabelsShown(inst)"
                  :title="
                    isExitLabelsShown(inst)
                      ? t('chart.pane.hideAllExitLabels')
                      : t('chart.pane.showAllExitLabels')
                  "
                  @click="onToggleExitLabels(instanceKey(inst.study))"
                >
                  <PhSignOut
                    :size="14"
                    aria-hidden="true"
                    :class="{ 'opacity-40': !isExitLabelsShown(inst) }"
                  />
                </button>
                <button
                  type="button"
                  class="study-settings-btn pointer-events-auto shrink-0"
                  data-testid="study-settings-main"
                  :aria-label="t('chart.pane.studySettings')"
                  @click="openStudySettings(instanceKey(inst.study))"
                >
                  <PhSlidersHorizontal :size="14" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  class="study-remove-btn pointer-events-auto shrink-0"
                  data-testid="study-remove-main"
                  :aria-label="t('chart.pane.removeStudy')"
                  @click="onRemoveStudy(instanceKey(inst.study))"
                >
                  <PhX :size="14" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div
              v-if="_hasSubPane"
              class="stack-moves"
              :style="{ right: `${stackMovesRightOffsetPx(_priceAxisWidth)}px` }"
            >
              <button
                type="button"
                class="stack-move-btn"
                :disabled="_mainStackIndex <= 0"
                data-testid="stack-up-main"
                :aria-label="t('chart.pane.moveMainPaneUp')"
                @click="onMainMoveUp"
              >
                <PhArrowUp :size="16" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="stack-move-btn"
                :disabled="_mainStackIndex >= _stackKeys.length - 1"
                data-testid="stack-down-main"
                :aria-label="t('chart.pane.moveMainPaneDown')"
                @click="onMainMoveDown"
              >
                <PhArrowDown :size="16" aria-hidden="true" />
              </button>
            </div>
            <DrawingStylePopover :pane-index="props.index" />
            <CandleChart
              ref="_mainChart"
              :candles="_display"
              :live-candle="_displayLive"
              :height="_chartHeight"
              :fill-height="_isPhone"
              :grow-height="!_isPhone"
              watermark
              :scale-settings="_scaleSettings"
              :bar-duration-ms="timeframeMs(props.pane.timeframe)"
              :plot-series="_instances.length > 0 ? _mainSeriesAll : undefined"
              :plot-candles="_instances.length > 0 ? _plotCandles : undefined"
              :plot-scale-assignments="_instances.length > 0 ? _mainScaleAssignments : undefined"
              :plot-candles-by-series="_instances.length > 0 ? _mainPlotCandles : undefined"
              :graphics-items="_instances.length > 0 ? _mainGraphicsItems : undefined"
              :graphics-bar-times="_barTimes"
              :trade-markers="_tradeMarkers"
              :focused-trade="_focusedTrade"
              :debug-bar-time-ms="_debugTimeMs"
              :drawings="_paneDrawings"
              :drawing-tool="drawing.tool"
              :magnet="drawing.magnet"
              :selected-drawing-id="drawing.selectedId"
              :pane-index="props.index"
              :pick-mode="replay.picking && replay.paneIndex === props.index"
              :replay-active="replay.active"
              @bar-pick="onBarPick"
              @crosshair="_hover = $event"
              @axis-width="_priceAxisWidth = $event"
              @axis-menu="onAxisMenu"
              @range-change="onMainRange"
              @drawing-add="drawing.addDrawing"
              @drawing-update="drawing.updateDrawing"
              @drawing-select="drawing.select"
              @drawing-delete-selected="drawing.removeSelected"
              @drawing-remove="drawing.removeDrawing"
              @drawing-erase-start="drawing.beginDrawingBatch"
              @drawing-erase-end="drawing.endDrawingBatch"
              @drawing-tool-change="drawing.setTool"
            />
            <!-- An unsettled first load is a loading state, not an
                 empty market: the skeleton stands until the fetch
                 settles, and only a settled empty or failed fetch
                 earns the "No data" wording. -->
            <div
              v-if="
                _display.length === 0 &&
                (_seriesLoadState === 'idle' || _seriesLoadState === 'loading')
              "
              class="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3"
              role="status"
              data-testid="chart-loading-state"
            >
              <div class="flex items-end gap-1.5" aria-hidden="true">
                <span
                  class="w-2 animate-pulse rounded-sm bg-surface-muted"
                  style="height: 2.25rem"
                />
                <span
                  class="w-2 animate-pulse rounded-sm bg-surface-muted"
                  style="height: 3.5rem"
                />
                <span
                  class="w-2 animate-pulse rounded-sm bg-surface-muted"
                  style="height: 2.75rem"
                />
                <span
                  class="w-2 animate-pulse rounded-sm bg-surface-muted"
                  style="height: 4.25rem"
                />
                <span class="w-2 animate-pulse rounded-sm bg-surface-muted" style="height: 3rem" />
              </div>
              <p class="text-body text-muted">{{ t('common.loading') }}</p>
            </div>
            <div
              v-else-if="
                _display.length === 0 &&
                (_seriesLoadState === 'empty' || _seriesLoadState === 'failed')
              "
              class="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2"
              role="status"
              data-testid="chart-empty-state"
            >
              <PhWarning :size="20" class="text-muted" aria-hidden="true" />
              <p class="text-body text-muted">{{ t('chart.dataWindow.noData') }}</p>
            </div>
          </div>
        </div>
        <SubPaneChart
          v-for="inst in _admittedPanelInstances"
          :key="instanceKey(inst.study)"
          :ref="(el) => bindSubChart(instanceKey(inst.study), el)"
          class="pane-subpane"
          :style="{ order: stackOrderOf(instanceKey(inst.study)) }"
          :height="heightOf(instanceKey(inst.study))"
          :hide-time-axis="_isPhone"
          :instance-id="instanceKey(inst.study)"
          :move-up-enabled="stackIndexOf(instanceKey(inst.study)) > 0"
          :move-down-enabled="stackIndexOf(instanceKey(inst.study)) < _stackKeys.length - 1"
          :series="subSeriesViewsOf(inst)"
          :scale-assignments="subScaleAssignmentsOf(inst)"
          :candles="inst.candles"
          :graphics-items="subGraphicsItemsOf(inst)"
          :graphics-bar-times="barTimesOf(inst)"
          :title="inst.result.meta?.title ?? inst.study.name"
          :legend-values="subLegendValuesOf(inst)"
          :error="errorOf(inst)"
          :hidden="isEyeHidden(inst)"
          :markers-hidden="isMarkersHidden(inst)"
          :show-markers-toggle="hasTradeMarkers(inst)"
          :exit-labels-shown="isExitLabelsShown(inst)"
          :show-exit-labels-toggle="hasTradeMarkers(inst)"
          @toggle-hidden="onToggleStudyHidden(instanceKey(inst.study))"
          @toggle-markers="onToggleStudyMarkers(instanceKey(inst.study))"
          @toggle-exit-labels="onToggleExitLabels(instanceKey(inst.study))"
          @range-change="onSubRange(instanceKey(inst.study), $event)"
          @move-up="moveStackKey(instanceKey(inst.study), -1)"
          @move-down="moveStackKey(instanceKey(inst.study), 1)"
          @remove="onRemoveStudy(instanceKey(inst.study))"
          @settings="openStudySettings(instanceKey(inst.study))"
        />
        <div
          v-for="pair in _resizePairs"
          :key="`resize-${pair.upper}-${pair.lower}`"
          class="pane-resize-handle"
          :class="{ 'is-dragging': _dragUpper === pair.upper }"
          :style="{ order: pair.order }"
          role="separator"
          aria-orientation="horizontal"
          :aria-label="
            t('chart.pane.resizeSplit', {
              upper: paneLabel(pair.upper),
              lower: paneLabel(pair.lower),
            })
          "
          :aria-valuenow="pairShare(pair)"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuetext="t('chart.pane.pixels', { count: heightOf(pair.upper) })"
          tabindex="0"
          :data-testid="`pane-resize-${pair.upper}`"
          @pointerdown="onResizePointerDown($event, pair)"
          @pointermove="onResizePointerMove"
          @pointerup="onResizePointerUp"
          @pointercancel="onResizePointerCancel"
          @contextmenu.prevent
          @dblclick="onResizeDblClick(pair)"
          @keydown="onResizeKeydown($event, pair)"
        >
          <span class="pane-resize-line" aria-hidden="true" />
          <span class="pane-resize-grip" aria-hidden="true" />
        </div>
        <p
          v-if="_subStack.capHit || pine.capRefusedPane === props.index"
          class="pane-cap-notice px-1.5 text-caption text-muted"
          role="status"
          data-testid="sub-pane-cap-notice"
          :style="{ order: _fixedOrder.notice }"
        >
          {{ t('chart.pane.maxIndicatorPanes', { count: MAX_INDICATOR_PANES }) }}
        </p>
        <p
          v-if="_timeframeNotice"
          class="pane-timeframe-notice px-1.5 text-caption text-muted"
          role="status"
          data-testid="pane-timeframe-notice"
          :style="{ order: _fixedOrder.notice }"
        >
          {{ _timeframeNotice }}
        </p>
      </div>
    </div>
    <!-- The replay surface is a row of the pane below the chart stack,
         not an overlay on it: it reserves its own height, so the
         controls never cover candles or legends and the panels below
         the pane keep their place. -->
    <ReplayBar v-if="_replayArmedHere" :style="{ order: 4 }" />
    <div v-if="_timeframeMenuOpen" class="fixed inset-0 z-50">
      <button
        type="button"
        class="absolute inset-0 h-full w-full cursor-default"
        :aria-label="t('chart.pane.closeTimeframeMenu')"
        data-testid="pane-timeframe-backdrop"
        @click="_timeframeMenuOpen = false"
      />
      <div
        class="absolute flex w-28 flex-col gap-0.5 rounded-md border border-border bg-surface p-1 shadow-lg"
        :style="{
          left: `${_timeframeMenuAnchor.x}px`,
          top: `${_timeframeMenuAnchor.y + 4}px`,
        }"
        role="listbox"
        :aria-label="t('chart.pane.timeframe')"
        data-testid="pane-timeframe-menu"
      >
        <button
          v-for="entry in _timeframeMenuEntries"
          :key="entry.timeframe"
          type="button"
          class="timeframe-menu-row"
          :class="entry.served ? undefined : 'text-muted'"
          role="option"
          :aria-selected="entry.served && entry.timeframe === props.pane.timeframe"
          :data-testid="`pane-timeframe-option-${entry.timeframe}`"
          @click="
            entry.served
              ? onTimeframeSelect(entry.timeframe)
              : onTimeframeUnavailable(entry.timeframe)
          "
        >
          <span class="flex-1">{{ entry.timeframe }}</span>
          <PhCheck
            v-if="entry.served && entry.timeframe === props.pane.timeframe"
            :size="14"
            aria-hidden="true"
          />
        </button>
      </div>
    </div>
    <div v-if="_chartTypeMenuOpen" class="fixed inset-0 z-50">
      <button
        type="button"
        class="absolute inset-0 h-full w-full cursor-default"
        :aria-label="t('chart.pane.closeChartTypeMenu')"
        data-testid="pane-chart-type-backdrop"
        @click="_chartTypeMenuOpen = false"
      />
      <div
        class="absolute flex w-44 flex-col gap-0.5 rounded-md border border-border bg-surface p-1 shadow-lg"
        :style="{
          left: `${_chartTypeMenuAnchor.x}px`,
          top: `${_chartTypeMenuAnchor.y + 4}px`,
        }"
        role="listbox"
        :aria-label="t('chart.pane.chartType')"
        data-testid="pane-chart-type-menu"
      >
        <button
          v-for="option in _chartTypeOptions"
          :key="option.type"
          type="button"
          class="timeframe-menu-row"
          role="option"
          :aria-selected="option.type === props.pane.chartType"
          :data-testid="`pane-chart-type-option-${option.type}`"
          @click="onChartTypeSelect(option.type)"
        >
          <component :is="option.icon" :size="14" aria-hidden="true" />
          <span class="flex-1">{{ t(option.labelKey) }}</span>
          <PhCheck v-if="option.type === props.pane.chartType" :size="14" aria-hidden="true" />
        </button>
        <!-- Transformed types never feed the engine (D3): the menu
             says so where the choice is made, not in a help page. -->
        <p
          v-if="props.pane.chartType !== 'candles'"
          class="border-t border-border px-2 pt-1.5 pb-1 text-caption text-muted"
          data-testid="pane-chart-type-display-note"
        >
          {{ t('chart.pane.displayOnlyNote') }}
        </p>
        <div
          v-if="props.pane.chartType === 'renko'"
          class="flex items-center gap-2 border-t border-border px-2 pt-1.5 pb-1"
        >
          <span class="flex-1 text-caption text-muted">{{ t('chart.pane.renkoBoxSize') }}</span>
          <input
            type="number"
            min="0"
            step="any"
            class="h-7 w-20 rounded border border-border bg-surface-muted px-1.5 text-body text-fg"
            :value="_renkoBoxDraft"
            data-testid="pane-renko-box-input"
            @focus="_renkoBoxFocused = true"
            @blur="_renkoBoxFocused = false"
            @change="onRenkoBoxChange"
            @input="onRenkoBoxInput"
          />
        </div>
      </div>
    </div>
    <div v-if="_overflowMenuOpen" class="fixed inset-0 z-50">
      <button
        type="button"
        class="absolute inset-0 h-full w-full cursor-default"
        :aria-label="t('chart.pane.closeOverflowMenu')"
        data-testid="pane-overflow-backdrop"
        @click="_overflowMenuOpen = false"
      />
      <div
        class="absolute flex w-52 flex-col gap-0.5 rounded-md border border-border bg-surface p-1 shadow-lg"
        :style="{
          left: `${_overflowMenuAnchor.x}px`,
          top: `${_overflowMenuAnchor.y + 4}px`,
        }"
        role="menu"
        :aria-label="t('chart.pane.moreActions')"
        data-testid="pane-overflow-menu"
      >
        <!-- Chart type is a single choice, so inside the actions menu
             it is a labelled radio group, not two action rows. -->
        <div role="group" :aria-label="t('chart.pane.chartType')">
          <p class="px-2 pt-1 pb-0.5 text-caption text-muted">{{ t('chart.pane.chartType') }}</p>
          <button
            v-for="option in _chartTypeOptions"
            :key="option.type"
            type="button"
            class="timeframe-menu-row"
            role="menuitemradio"
            :aria-checked="option.type === props.pane.chartType"
            :data-testid="`overflow-chart-${option.type}`"
            @click="onOverflowChartType(option.type)"
          >
            <component :is="option.icon" :size="14" aria-hidden="true" />
            <span class="flex-1">{{ t(option.labelKey) }}</span>
            <PhCheck v-if="option.type === props.pane.chartType" :size="14" aria-hidden="true" />
          </button>
          <!-- Same honesty as the desktop dropdown (D3): the note
               and the Renko box belong to the phone menu too, since
               the phone is where the type gets picked there. -->
          <p
            v-if="props.pane.chartType !== 'candles'"
            class="px-2 pt-1 pb-0.5 text-caption text-muted"
            data-testid="overflow-chart-type-display-note"
          >
            {{ t('chart.pane.displayOnlyNote') }}
          </p>
          <div
            v-if="props.pane.chartType === 'renko'"
            class="flex items-center gap-2 px-2 pt-1 pb-0.5"
          >
            <span class="flex-1 text-caption text-muted">{{ t('chart.pane.renkoBoxSize') }}</span>
            <input
              type="number"
              min="0"
              step="any"
              class="h-7 w-20 rounded border border-border bg-surface-muted px-1.5 text-body text-fg"
              :value="_renkoBoxDraft"
              data-testid="overflow-renko-box-input"
              @focus="_renkoBoxFocused = true"
              @blur="_renkoBoxFocused = false"
              @change="onRenkoBoxChange"
              @input="onRenkoBoxInput"
            />
          </div>
        </div>
        <button
          type="button"
          class="timeframe-menu-row"
          role="menuitemcheckbox"
          :aria-checked="_replayArmedHere"
          data-testid="overflow-replay"
          @click="onOverflowReplay"
        >
          <PhClockCounterClockwise :size="14" aria-hidden="true" />
          <span class="flex-1">{{ t('chart.pane.barReplay') }}</span>
          <PhCheck v-if="_replayArmedHere" :size="14" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="timeframe-menu-row"
          data-testid="overflow-fullscreen"
          @click="onOverflowFullscreen"
        >
          <component
            :is="props.isFullscreen ? PhArrowsIn : PhArrowsOut"
            :size="14"
            aria-hidden="true"
          />
          <span class="flex-1">{{
            t(props.isFullscreen ? 'chart.fullscreen.exit' : 'chart.fullscreen.enter')
          }}</span>
        </button>
        <button
          type="button"
          class="timeframe-menu-row"
          data-testid="overflow-screenshot"
          @click="onOverflowScreenshot"
        >
          <PhCamera :size="14" aria-hidden="true" />
          <span class="flex-1">{{ t('chart.pane.saveChartImage') }}</span>
        </button>
      </div>
    </div>
    <div v-if="_axisMenu" class="fixed inset-0 z-50">
      <button
        type="button"
        class="absolute inset-0 h-full w-full"
        :class="_isPhone ? 'bg-black/50' : ''"
        :aria-label="t('chart.pane.closeAxisMenu')"
        data-testid="axis-menu-backdrop"
        @click="_axisMenu = undefined"
      />
      <section
        class="axis-menu absolute flex flex-col gap-0.5 rounded-md border border-border bg-surface p-1 shadow-lg"
        :class="
          _isPhone
            ? 'inset-x-0 bottom-0 max-h-[82dvh] overflow-y-auto rounded-t-2xl border-t p-2'
            : 'w-60'
        "
        :style="_axisMenuStyle"
        data-testid="axis-menu"
        :aria-label="
          _axisMenu.kind === 'price' ? t('chart.axisMenu.price') : t('chart.axisMenu.time')
        "
      >
        <template v-if="_axisMenu.kind === 'price'">
          <button
            type="button"
            class="axis-menu-row"
            data-testid="axis-auto-scale"
            @click="updateScale({ auto: !_scaleSettings.auto })"
          >
            <span class="flex-1">{{ t('chart.axisMenu.autoScale') }}</span>
            <PhCheck v-if="_scaleSettings.auto" :size="16" aria-hidden="true" />
          </button>
          <p class="axis-menu-label">{{ t('chart.axisMenu.scaleMode') }}</p>
          <button
            v-for="mode in SCALE_MODES"
            :key="mode.id"
            type="button"
            class="axis-menu-row"
            :data-testid="`axis-mode-${mode.id}`"
            @click="updateScale({ mode: mode.id })"
          >
            <span class="flex-1">{{ mode.label }}</span>
            <PhCheck v-if="_scaleSettings.mode === mode.id" :size="16" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="axis-menu-row"
            data-testid="axis-invert"
            @click="updateScale({ inverted: !_scaleSettings.inverted })"
          >
            <span class="flex-1">{{ t('chart.axisMenu.invertScale') }}</span>
            <PhCheck v-if="_scaleSettings.inverted" :size="16" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="axis-menu-row"
            data-testid="axis-move-side"
            @click="updateScale({ side: _scaleSettings.side === 'right' ? 'left' : 'right' })"
          >
            <span class="flex-1">
              {{
                _scaleSettings.side === 'right'
                  ? t('chart.axisMenu.moveScaleToLeft')
                  : t('chart.axisMenu.moveScaleToRight')
              }}
            </span>
          </button>
          <button
            type="button"
            class="axis-menu-row axis-menu-more"
            data-testid="axis-scale-lines"
            @click="onOpenScaleSheet"
          >
            <PhSlidersHorizontal :size="16" aria-hidden="true" />
            <span class="flex-1">{{ t('chart.axisMenu.scaleAndLines') }}</span>
          </button>
        </template>
        <template v-else>
          <button
            type="button"
            class="axis-menu-row"
            data-testid="axis-reset-view"
            @click="onAxisResetView"
          >
            <span class="flex-1">{{ t('chart.axisMenu.resetView') }}</span>
          </button>
          <button
            type="button"
            class="axis-menu-row"
            data-testid="axis-go-latest"
            @click="onAxisGoToLatest"
          >
            <span class="flex-1">{{ t('chart.axisMenu.goToLatest') }}</span>
          </button>
          <p class="axis-menu-label">{{ t('chart.axisMenu.timezone') }}</p>
          <button
            type="button"
            class="axis-menu-row"
            data-testid="axis-tz-utc"
            @click="updateScale({ timeZone: 'utc' })"
          >
            <span class="flex-1">UTC</span>
            <PhCheck v-if="_scaleSettings.timeZone === 'utc'" :size="16" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="axis-menu-row"
            data-testid="axis-tz-local"
            @click="updateScale({ timeZone: 'local' })"
          >
            <span class="flex-1">{{ t('chart.axisMenu.local') }}</span>
            <PhCheck v-if="_scaleSettings.timeZone === 'local'" :size="16" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="axis-menu-row axis-menu-more"
            data-testid="axis-scale-lines"
            @click="onOpenScaleSheet"
          >
            <PhSlidersHorizontal :size="16" aria-hidden="true" />
            <span class="flex-1">{{ t('chart.axisMenu.scaleAndLines') }}</span>
          </button>
        </template>
      </section>
    </div>
    <div v-if="_scaleSheetOpen" class="fixed inset-0 z-50">
      <button
        type="button"
        class="absolute inset-0 h-full w-full"
        :class="_isPhone ? 'bg-black/50' : ''"
        :aria-label="t('chart.scaleSheet.close')"
        data-testid="scale-sheet-backdrop"
        @click="_scaleSheetOpen = false"
      />
      <section
        class="absolute flex flex-col gap-2 rounded-md border border-border bg-surface p-3 shadow-lg"
        :class="
          _isPhone
            ? 'inset-x-0 bottom-0 max-h-[82dvh] overflow-y-auto rounded-t-2xl border-t'
            : 'top-1/2 left-1/2 max-h-[82dvh] w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto'
        "
        data-testid="scale-sheet"
        :aria-label="t('chart.scaleSheet.title')"
      >
        <div class="flex min-h-11 items-center gap-2">
          <h3 class="min-w-0 flex-1 truncate text-body font-semibold">
            {{ t('chart.scaleSheet.title') }}
          </h3>
          <AppButton
            :icon="PhX"
            :tooltip="t('chart.scaleSheet.closeSettings')"
            variant="ghost"
            testid="scale-sheet-close"
            @click="_scaleSheetOpen = false"
          />
        </div>
        <h4 class="sheet-section-label">{{ t('chart.scaleSheet.priceScale') }}</h4>
        <label class="scale-sheet-row">
          <span class="text-fg">{{ t('chart.scaleSheet.scalePlacement') }}</span>
          <select
            class="scale-sheet-select"
            :value="_scaleSettings.side"
            data-testid="scale-sheet-side"
            @change="onSheetSide"
          >
            <option value="right">{{ t('chart.scaleSheet.right') }}</option>
            <option value="left">{{ t('chart.scaleSheet.left') }}</option>
          </select>
        </label>
        <label class="scale-sheet-row">
          <span class="text-fg">{{ t('chart.scaleSheet.lastValueSymbol') }}</span>
          <select
            class="scale-sheet-select"
            :value="_scaleSettings.lastValue"
            data-testid="scale-sheet-last-value"
            @change="onSheetLastValue"
          >
            <option v-for="option in LAST_VALUE_OPTIONS" :key="option.id" :value="option.id">
              {{ option.label }}
            </option>
          </select>
        </label>
        <label class="scale-sheet-row">
          <span class="text-fg">{{ t('chart.scaleSheet.highLow') }}</span>
          <select
            class="scale-sheet-select"
            :value="_scaleSettings.highLow"
            data-testid="scale-sheet-high-low"
            @change="onSheetHighLow"
          >
            <option v-for="option in HIGH_LOW_OPTIONS" :key="option.id" :value="option.id">
              {{ option.label }}
            </option>
          </select>
        </label>
        <label class="scale-sheet-row">
          <span class="text-fg">{{ t('chart.scaleSheet.countdown') }}</span>
          <input
            type="checkbox"
            class="h-4 w-4 shrink-0 accent-(--color-accent)"
            :checked="_scaleSettings.countdown"
            data-testid="scale-sheet-countdown"
            @change="onSheetCountdown"
          />
        </label>
        <h4 class="sheet-section-label">{{ t('chart.scaleSheet.timeScale') }}</h4>
        <label class="scale-sheet-row">
          <span class="text-fg">{{ t('chart.scaleSheet.weekday') }}</span>
          <input
            type="checkbox"
            class="h-4 w-4 shrink-0 accent-(--color-accent)"
            :checked="_scaleSettings.weekday"
            data-testid="scale-sheet-weekday"
            @change="onSheetWeekday"
          />
        </label>
        <label class="scale-sheet-row">
          <span class="text-fg">{{ t('chart.scaleSheet.dateFormat') }}</span>
          <select
            class="scale-sheet-select"
            :value="_scaleSettings.dateFormat"
            data-testid="scale-sheet-date-format"
            @change="onSheetDateFormat"
          >
            <option v-for="option in DATE_FORMAT_OPTIONS" :key="option.id" :value="option.id">
              {{ option.label }}
            </option>
          </select>
        </label>
        <label class="scale-sheet-row">
          <span class="text-fg">{{ t('chart.scaleSheet.timeFormat') }}</span>
          <select
            class="scale-sheet-select"
            :value="_scaleSettings.timeFormat"
            data-testid="scale-sheet-time-format"
            @change="onSheetTimeFormat"
          >
            <option v-for="option in TIME_FORMAT_OPTIONS" :key="option.id" :value="option.id">
              {{ option.label }}
            </option>
          </select>
        </label>
      </section>
    </div>
    <div v-if="_settingsOpen" class="fixed inset-0 z-50">
      <button
        type="button"
        class="absolute inset-0 h-full w-full"
        :class="_isPhone ? 'bg-black/50' : ''"
        :aria-label="t('chart.studySettings.close')"
        data-testid="study-settings-backdrop"
        @click="_settingsOpen = false"
      />
      <section
        class="absolute flex flex-col gap-2 rounded-md border border-border bg-surface p-3 shadow-lg"
        :class="
          _isPhone
            ? 'inset-x-0 bottom-0 max-h-[82dvh] overflow-y-auto rounded-t-2xl border-t'
            : 'top-1/2 left-1/2 max-h-[82dvh] w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto'
        "
        data-testid="study-settings"
        :aria-label="t('chart.pane.studySettings')"
      >
        <div class="flex min-h-11 items-center gap-2">
          <h3 class="min-w-0 flex-1 truncate text-body font-semibold">
            {{ _settingsStudy?.name ?? t('chart.pane.studyFallback') }}
          </h3>
          <AppButton
            :icon="PhX"
            :tooltip="t('chart.scaleSheet.closeSettings')"
            variant="ghost"
            testid="study-settings-close"
            @click="_settingsOpen = false"
          />
        </div>
        <!-- The sheet's two primary actions share one row at every
             width: stacked, each cost a line of inputs and read as
             its own unrelated group. -->
        <div class="flex items-stretch gap-2">
          <AppButton
            class="min-w-0 flex-1"
            :icon="PhCode"
            :label="t('chart.studySettings.editInEditor')"
            testid="study-edit-in-editor"
            @click="onEditStudyInEditor"
          />
          <AppButton
            class="min-w-0 flex-1"
            :icon="PhArrowCounterClockwise"
            :label="t('chart.studySettings.resetDefaults')"
            :disabled="_settingsOptimiserActive"
            testid="study-settings-reset-defaults"
            @click="resetStudyInputsToDefaults"
          />
        </div>
        <p
          v-if="_settingsOptimiserActive"
          class="text-body text-short"
          data-testid="study-settings-optimiser-active"
        >
          {{ t('chart.studySettings.optimiserActive') }}
        </p>
        <p
          v-if="_appliedParamSetLabel !== undefined"
          class="text-body text-short"
          data-testid="study-settings-param-set-label"
        >
          {{ _appliedParamSetLabel
          }}<span v-if="_appliedParamSetModified" data-testid="study-settings-param-set-modified">{{
            ' ' + t('chart.studySettings.paramSetModified')
          }}</span>
        </p>
        <p
          v-if="_appliedParamSetWarning !== undefined"
          class="text-caption text-muted"
          data-testid="study-settings-param-set-warning"
          role="note"
        >
          {{ _appliedParamSetWarning }}
        </p>
        <AppButton
          v-if="_paramSetSignedIn"
          class="self-start"
          :icon="PhDownloadSimple"
          :label="t('chart.studySettings.loadLastOptimisation')"
          :disabled="!_paramSetLoadAvailable"
          testid="study-settings-load-last-optimisation"
          @click="loadLastOptimisation"
        />
        <ScriptInputs
          :inputs="pine.inputs"
          :values="pine.inputValues"
          :disabled="_settingsOptimiserActive"
          @change="onStudyInputChange"
        />
      </section>
    </div>
  </section>
</template>

<style scoped>
/* The stage is a flex column at every size, so the main chart can
   grow into the stage's full height: the workbench is exactly the
   main chart's fitted stack share, and a chart that kept a smaller
   fixed height would leave a dead band under its time axis. */
.chart-stage {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

/* The stack body carries the whole stack (workbench, sub-panes,
   handles) beside the drawing toolbar's rail: the rail spans the
   full stack height, TradingView-style, so the main chart's height
   is its fitted share of the stage and never the accidental height
   of the toolbar's button column. The column reproduces the pane's
   own 2px row gap, so the stack's internal seams are unchanged. */
.pane-stack-body {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  gap: 0.25rem;
}

.pane-stack-column {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  gap: 0.125rem;
}

/* The rail only ever scrolls when the stage is squeezed below the
   button column's natural height (a short window, the bottom panel
   open over several sub-panes): the buttons stay reachable and no
   scrollbar shows for it. */
.pane-stack-rail {
  flex: none;
  overflow-y: auto;
  scrollbar-width: none;
}

.pane-stack-rail::-webkit-scrollbar {
  display: none;
}

/* In a fullscreen pane grid the pane column gains real height to
   hand down: the workbench takes the leftover (the phone layout does
   the same), so the main chart grows past its stack-height floor
   instead of leaving a dead band under its time axis. */
.pane-grid:fullscreen .chart-workbench {
  flex: 1 1 auto;
  min-height: 0;
}

/* Above the legend stack (z-10): where a legend row ends beside the
   arrows, the arrows stay the topmost hit target. */
.stack-moves {
  position: absolute;
  top: 2px;
  z-index: 20;
  display: flex;
  gap: 4px;
}

/* The handle straddles the boundary it resizes: the box is tall
   enough for a fingertip, and the negative margins centre it on the
   seam so it adds no height of its own to the stack total. */
.pane-resize-handle {
  position: relative;
  z-index: 30;
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  height: 18px;
  margin: -9px 0;
  cursor: row-resize;
  touch-action: none;
  user-select: none;
  -webkit-touch-callout: none;
}

.pane-resize-line {
  position: absolute;
  right: 0;
  left: 0;
  height: 1px;
  background: var(--color-border);
}

.pane-resize-grip {
  position: relative;
  width: 24px;
  height: 2px;
  border-radius: 999px;
  background: var(--color-border);
}

.pane-resize-handle:hover .pane-resize-line,
.pane-resize-handle:focus-visible .pane-resize-line,
.pane-resize-handle.is-dragging .pane-resize-line,
.pane-resize-handle:hover .pane-resize-grip,
.pane-resize-handle:focus-visible .pane-resize-grip,
.pane-resize-handle.is-dragging .pane-resize-grip {
  background: var(--color-accent);
}

.pane-resize-handle:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: -2px;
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

/* The legend row answers to long-press and double-tap gestures, so
   the OS text callout must never fight the press. */
.study-legend-row {
  -webkit-touch-callout: none;
}

/* A legend value is a number, and a number cut mid-digit still
   reads as data, so the values wrap inside their one-line box: a
   value the row cannot fit whole drops to the clipped second line
   and leaves the row, instead of ending part-shown where the
   buttons begin. A single value wider than the box itself keeps
   the blend-out fade as its fallback. */
.study-legend-values {
  flex-wrap: wrap;
  align-content: flex-start;
  max-height: 1lh;
  mask-image: linear-gradient(to right, black calc(100% - 12px), transparent);
}

.study-remove-btn,
.study-settings-btn,
.study-visibility-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  margin-left: 4px;
  border-radius: 4px;
  vertical-align: -5px;
  color: var(--color-muted);
}

.study-remove-btn:hover,
.study-settings-btn:hover,
.study-visibility-btn:hover {
  background: var(--color-surface-muted);
  color: var(--color-text);
}

/* The symbol is the one header item that may give up width: without
   a truncation chain the button overflows its wrapper and paints
   over the timeframe button next to it. */
.pane-header :deep(.pane-symbol-button) {
  min-width: 0;
  max-width: 100%;
}

.pane-header :deep(.pane-symbol-button > span) {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.timeframe-menu-row {
  display: flex;
  width: 100%;
  min-height: 36px;
  align-items: center;
  gap: 0.5rem;
  border-radius: 0.375rem;
  padding: 0 0.5rem;
  text-align: left;
  font-size: var(--text-body);
  color: var(--color-text);
}

.timeframe-menu-row:hover {
  background: var(--color-surface-muted);
}

.axis-menu-row {
  display: flex;
  width: 100%;
  min-height: 36px;
  align-items: center;
  gap: 0.5rem;
  border-radius: 0.375rem;
  padding: 0 0.5rem;
  text-align: left;
  font-size: var(--text-body);
  color: var(--color-text);
}

.axis-menu-row:hover {
  background: var(--color-surface-muted);
}

.axis-menu-label {
  padding: 0.375rem 0.5rem 0.125rem;
  font-size: var(--text-caption);
  font-weight: 600;
  letter-spacing: var(--tracking-label);
  text-transform: uppercase;
  color: var(--color-muted);
}

/* Same label typography as the axis menus, but sheet rows sit flush at
   the section edge, so the horizontal menu padding would indent the
   heading against everything below it. */
.sheet-section-label {
  padding: 0.375rem 0 0.125rem;
  font-size: var(--text-caption);
  font-weight: 600;
  letter-spacing: var(--tracking-label);
  text-transform: uppercase;
  color: var(--color-muted);
}

.axis-menu-more {
  margin-top: 0.25rem;
  border-top: 1px solid var(--color-border);
  border-radius: 0;
  padding-top: 0.25rem;
}

.scale-sheet-row {
  display: flex;
  min-height: 36px;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  font-size: var(--text-body);
}

.scale-sheet-select {
  width: 11rem;
  flex: none;
  border-radius: 0.375rem;
  border: 1px solid var(--color-border);
  background: var(--color-surface-muted);
  padding: 0.25rem 0.375rem;
  font-size: var(--text-body);
  color: var(--color-text);
}

@media (min-width: 769px) {
  /* Desktop reveals the arrows on pane hover, like TradingView;
     touch layouts cannot hover, so there they stay visible. */
  .stack-moves {
    opacity: 0;
  }

  .chart-pane:hover .stack-moves {
    opacity: 1;
  }
}

@media (max-width: 768px) {
  .stack-move-btn::after {
    content: '';
    position: absolute;
    inset: -11px -4px;
  }

  /* The legend glyph buttons grow their hit area the same way the
     stack-move arrows do: small chrome, generous invisible target. */
  .study-remove-btn::after,
  .study-settings-btn::after,
  .study-visibility-btn::after {
    content: '';
    position: absolute;
    inset: -12px -6px;
  }

  .axis-menu-row {
    min-height: 44px;
  }

  .timeframe-menu-row {
    min-height: 44px;
  }

  .scale-sheet-row {
    min-height: 44px;
  }
}

@media (min-width: 769px) {
  /* The pane column fills the grid row the view gives it, and the
     workbench takes whatever height the fitted sub-panes leave over
     when there is no split to pin it to (with a split, the inline
     style pins it to its fitted share instead). */
  .chart-pane {
    height: 100%;
    min-height: 0;
  }

  .chart-workbench {
    flex: 1 1 auto;
    min-height: 0;
  }
}

@media (min-width: 1101px) {
  .pane-header {
    height: 28px;
  }

  .pane-header :deep(.app-button) {
    height: 28px;
    min-height: 28px;
    padding-top: 0;
    padding-bottom: 0;
  }
}

@media (max-width: 1100px) {
  .pane-header {
    min-height: 44px;
  }

  /* The Indicators button keeps its icon at tablet widths and drops
     its label: with several panes side by side, the labelled button
     would push the header's own controls off the pane. */
  .pane-header :deep(.pane-indicators-button > span) {
    display: none;
  }
}

@media (max-width: 768px) {
  /* The pane column fills the grid row the view gives it, and the
     workbench takes whatever height the fixed rows leave over, so the
     chart ends at the tab bar instead of at its fixed desktop height.
     Overflow stays hidden so no combination of rows and sub-panes can
     ever push the page into a vertical scroll. */
  .chart-pane {
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }

  .chart-workbench {
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
  }

  /* The strip's second row: the drawing tools live here while the
     drawing section is active, directly under the strip row at the
     pane's top. */
  .pane-draw-row {
    overflow-x: auto;
    border-bottom: 1px solid var(--color-border);
    padding-top: 0.25rem;
    padding-bottom: 0.25rem;
    scrollbar-width: none;
  }

  .pane-draw-row::-webkit-scrollbar {
    display: none;
  }

  /* Stack order comes from the inline order bindings (control strip
     first, then the main chart and the indicator panels): the pane
     header is the strip's main row (symbol, timeframe, chart type,
     drawing-group toggle) above the chart, and the drawing tools
     move to the strip's second row while active. */
  /* The strip fits the phone viewport instead of scrolling: a
     scrollable strip with a hidden scrollbar rested wherever a touch
     left it, which pushed the symbol button off the left edge and
     clipped the timeframe selector's first digit with no visible cue
     that the row could scroll at all. The controls are sized to fit
     (36px buttons, the symbol button icon-only, no remove button --
     the Menu sheet carries pane removal), so the row never needs to
     scroll. 36px is the compact touch floor: the strip's height
     belongs to the chart, and the targets stay comfortably tappable.
     The strip also drops the 44px pane-header floor the tablet rules
     set -- its own 36px buttons set the height instead. The pane
     switcher tab above the strip already names the symbol and
     timeframe in text. */
  .pane-header {
    flex-wrap: nowrap;
    min-height: 0;
    border-bottom: 1px solid var(--color-border);
    padding-top: 0.125rem;
    padding-bottom: 0.125rem;
  }

  .pane-header :deep(.app-button) {
    min-width: 36px;
    min-height: 36px;
  }

  .pane-header :deep(.pane-symbol-button > span) {
    display: none;
  }

  /* The legend row stays compact, but its buttons owe a fingertip a
     full-size target: the visible glyph stays 20px and the hit area
     grows through invisible padding, like the stack arrows. */
  .study-remove-btn::after,
  .study-settings-btn::after,
  .study-visibility-btn::after {
    content: '';
    position: absolute;
    inset: -12px -6px;
  }
}

@media (max-width: 430px) {
  .chart-type-switch :deep(button > span) {
    display: none;
  }
}
</style>
