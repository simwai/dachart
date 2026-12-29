<script setup lang="ts">
import { PhChartLineUp, PhTable } from "@phosphor-icons/vue"
import { from } from "super-result"
import { computed, onBeforeUnmount, ref, watch } from "vue"
import { useI18n } from "vue-i18n"

import type { CandleSource } from "../../shared/candle.js"
import type { PineCandle, PineRunResult, PineTableView } from "../../shared/pine.js"
import type { TesterProperties } from "../../shared/tester-properties.js"
import type { WfoConfig, WfoResultSummary } from "../../shared/wfo.js"
import { DEFAULT_TESTER_RANGE, type TesterRangeSelection } from "../../shared/tester-range.js"
import {
  buildPanelSections,
  EMPTY_PANEL_SELECTION,
  panelSelectionStorageKey,
  parsePanelSelection,
  resolveSelectedKey,
  serializePanelSelection,
  type PanelSelection,
} from "../pine/bottom-panel-sections.js"
import {
  PANEL_MINIMIZE_SLOP_PX,
  clampPanelDragHeightPx,
  isMinimizedPanelHeight,
  resolvePanelSnap,
  type PanelSnap,
} from "../pine/bottom-panel-height.js"
import { buildTesterPicker, scriptIdFromTesterKey } from "../pine/tester-picker.js"
import { useLayoutMode } from "../composables/use-layout-mode.js"
import { useTesterSelectionStore } from "../stores/tester-selection-store.js"
import PineTables from "./pine-tables.vue"
import StrategyTester from "./strategy-tester.vue"

export interface TesterPanelEntry {
  readonly kind: "tester"
  readonly key: string
  readonly name: string
  readonly result: PineRunResult
  readonly candles: readonly PineCandle[]
  readonly timeframe: string
  /** Absent for panes whose source supplies no funding history. */
  readonly symbolId: string | undefined
  readonly source: CandleSource | undefined
  /**
   * The tester window stored on the strategy's layout instance;
   * absent = the full range. Standalone entries carry none and keep
   * their selection inside the tester instead.
   */
  readonly testerRange?: TesterRangeSelection | undefined
  /**
   * The tester property overrides stored on the strategy's layout
   * instance; absent = the script's declared values. Standalone
   * entries carry the session's overrides instead.
   */
  readonly testerProperties?: TesterProperties | undefined
  /**
   * A run the tester picker started for a saved script that is not
   * plotted on the chart. Standalone entries never govern the chart,
   * so the tester-selection publishing skips them.
   */
  readonly standalone?: boolean
  /** The script source the walk-forward mode runs candidates from;
   * absent = the entry cannot offer WFO. */
  readonly scriptSource?: string | undefined
  /** The pane's symbol, the identity WFO candidates execute on. */
  readonly symbol?: string | undefined
  /** The walk-forward config stored on the strategy's layout
   * instance; absent = no WFO run configured yet. */
  readonly wfoConfig?: WfoConfig | undefined
  /** The headline summary of the instance's last WFO result. */
  readonly wfoResultSummary?: WfoResultSummary | undefined
}

export interface TablesPanelEntry {
  readonly kind: "tables"
  readonly key: string
  readonly name: string
  readonly tables: readonly PineTableView[]
}

export type BottomPanelEntry = TesterPanelEntry | TablesPanelEntry

interface Props {
  entries: readonly BottomPanelEntry[]
  /** The layout the entries belong to; the panel's selection is
   * remembered per layout, so it needs the layout's identity. */
  layoutId?: string | undefined
  /** Saved scripts the tester picker offers below the chart's own
   * strategies; picking one emits `pickSaved` for the parent to run. */
  savedScripts?: readonly { readonly id: string; readonly name: string }[] | undefined
  /** Why the last saved-script pick produced no tester entry. */
  standaloneNote?: string | undefined
}

const props = defineProps<Props>()

const { t } = useI18n()

const emit = defineEmits<{
  pickSaved: [scriptId: string]
  testerRangeChange: [key: string, range: TesterRangeSelection]
  testerPropertiesChange: [key: string, properties: TesterProperties]
  testerWfoConfigChange: [key: string, config: WfoConfig]
  testerWfoResultSummaryChange: [key: string, summary: WfoResultSummary]
}>()

function loadSelection(layoutId: string | undefined): PanelSelection {
  if (layoutId === undefined) {
    return EMPTY_PANEL_SELECTION
  }
  // Storage unavailable (private mode): fall back to no memory.
  const stored = from(() => window.localStorage.getItem(panelSelectionStorageKey(layoutId)))
  return parsePanelSelection(stored.ok ? stored.value : null)
}

const _selection = ref<PanelSelection>(loadSelection(props.layoutId))

watch(
  () => props.layoutId,
  (layoutId) => {
    _selection.value = loadSelection(layoutId)
  },
)

function persistSelection(next: PanelSelection): void {
  _selection.value = next
  const layoutId = props.layoutId
  if (layoutId === undefined) {
    return
  }
  void from(() => {
    window.localStorage.setItem(panelSelectionStorageKey(layoutId), serializePanelSelection(next))
  })
}

const _testers = computed(() =>
  props.entries.filter((entry): entry is TesterPanelEntry => entry.kind === "tester"),
)
const _tablesEntries = computed(() =>
  props.entries.filter((entry): entry is TablesPanelEntry => entry.kind === "tables"),
)

const _standaloneTester = computed(() => _testers.value.find((tester) => tester.standalone))

const _picker = computed(() =>
  buildTesterPicker({
    chartTesters: _testers.value
      .filter((tester) => !tester.standalone)
      .map((tester) => ({ key: tester.key, name: tester.name })),
    savedScripts: props.savedScripts ?? [],
    standalone:
      _standaloneTester.value === undefined
        ? undefined
        : { key: _standaloneTester.value.key, name: _standaloneTester.value.name },
  }),
)

// The tester section exists when the chart carries a strategy or
// when saved scripts give the picker something to run: a layout
// without a plotted strategy still gets a working tester.
const _sections = computed(() =>
  buildPanelSections(
    _testers.value.length > 0 || (props.savedScripts?.length ?? 0) > 0,
    _tablesEntries.value,
  ),
)

const _activeSectionKey = computed(() =>
  resolveSelectedKey(
    _sections.value.map((section) => section.key),
    _selection.value.sectionKey,
  ),
)
const _activeSection = computed(() =>
  _sections.value.find((section) => section.key === _activeSectionKey.value),
)

const _activeTester = computed(() => {
  const key = resolveSelectedKey(
    _testers.value.map((tester) => tester.key),
    _selection.value.strategyKey,
  )
  return _testers.value.find((tester) => tester.key === key)
})

const _activeTables = computed(() =>
  _tablesEntries.value.find((entry) => entry.key === _activeSectionKey.value),
)

const { isPhone } = useLayoutMode()

// The panel resizes by dragging the handle on its top edge, on
// every layout. On the phone the panel is a bottom sheet and the
// drag settles into a snap stop; wider layouts keep the released
// height, the way the chart pane's stack splits keep theirs. Both
// can be dragged all the way down to the handle bar itself: that
// is the minimized state, a resize outcome rather than a separate
// collapse mode, and dragging or tapping the handle brings the
// panel back. The snap is a max-height on the panel itself; the
// content scrolls inside it, as it did under the old single cap.
const _snap = ref<PanelSnap>("compact")
const _customHeightPx = ref<number | undefined>(undefined)
const _minimized = ref(false)
const _panelEl = ref<HTMLElement | undefined>(undefined)
const _handleEl = ref<HTMLElement | undefined>(undefined)
const _dragging = ref(false)
let _drag:
  | {
      startY: number
      startHeight: number
      headerHeightPx: number
      lastHeightPx: number
      moved: boolean
    }
  | undefined
let _wasDragged = false

const _isMinimized = computed(() =>
  isPhone.value ? _snap.value === "minimized" : _minimized.value,
)

// A user-dragged height on the wider layouts caps the panel inline;
// the phone's cap comes from its snap classes instead.
const _panelStyle = computed(() =>
  !isPhone.value && !_minimized.value && _customHeightPx.value !== undefined
    ? { maxHeight: `${_customHeightPx.value}px` }
    : undefined,
)

function headerHeightPx(): number {
  return _handleEl.value?.offsetHeight ?? 24
}

function onHandlePointerDown(event: PointerEvent): void {
  const el = _panelEl.value
  if (!el || _drag !== undefined) {
    return
  }
  const height = el.getBoundingClientRect().height
  _drag = {
    startY: event.clientY,
    startHeight: height,
    headerHeightPx: headerHeightPx(),
    lastHeightPx: height,
    moved: false,
  }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  _dragging.value = true
}

function onHandlePointerMove(event: PointerEvent): void {
  const drag = _drag
  const el = _panelEl.value
  if (!drag || !el) {
    return
  }
  const delta = drag.startY - event.clientY
  if (Math.abs(delta) > 6) {
    drag.moved = true
  }
  if (!drag.moved) {
    return
  }
  const next = clampPanelDragHeightPx(
    drag.startHeight + delta,
    window.innerHeight,
    drag.headerHeightPx,
  )
  drag.lastHeightPx = next
  el.style.maxHeight = `${Math.round(next)}px`
  // A minimized panel has no visible body to grow, so the drag
  // un-minimizes it live once it leaves the header's landing zone;
  // otherwise the gesture would move nothing on screen until the
  // pointer was released.
  if (_isMinimized.value && !isMinimizedPanelHeight(next, drag.headerHeightPx)) {
    if (isPhone.value) {
      _snap.value = "compact"
    } else {
      _minimized.value = false
    }
  }
}

// Where a released drag leaves the panel: a snap stop on the
// phone, the dragged height (or minimized, inside the header's
// landing zone) on the wider layouts.
function settleDrag(heightPx: number, headerPx: number): void {
  if (isPhone.value) {
    _snap.value = resolvePanelSnap(heightPx, window.innerHeight, headerPx)
    return
  }
  if (isMinimizedPanelHeight(heightPx, headerPx)) {
    _minimized.value = true
    _customHeightPx.value = undefined
    return
  }
  _minimized.value = false
  _customHeightPx.value = Math.round(heightPx)
}

function onHandlePointerUp(): void {
  const drag = _drag
  const el = _panelEl.value
  _drag = undefined
  _dragging.value = false
  if (!drag || !el) {
    return
  }
  _wasDragged = drag.moved
  if (!drag.moved) {
    return
  }
  el.style.maxHeight = ""
  settleDrag(drag.lastHeightPx, drag.headerHeightPx)
  // When the settled height equals the one already bound, Vue sees
  // no style change and would leave the cleared inline value gone;
  // write the settled cap back so the panel keeps it.
  if (!isPhone.value && !_minimized.value && _customHeightPx.value !== undefined) {
    el.style.maxHeight = `${_customHeightPx.value}px`
  }
}

function onHandleClick(): void {
  // A drag ends in a click as well; only a clean tap toggles.
  if (_wasDragged) {
    _wasDragged = false
    return
  }
  if (isPhone.value) {
    _snap.value = _snap.value === "compact" ? "expanded" : "compact"
    return
  }
  _minimized.value = !_minimized.value
}

const PANEL_KEY_STEP_PX = 8

function onHandleKeydown(event: KeyboardEvent): void {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault()
    onHandleClick()
    return
  }
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
    return
  }
  event.preventDefault()
  if (isPhone.value) {
    const stops: readonly PanelSnap[] = ["minimized", "compact", "expanded"]
    const at = stops.indexOf(_snap.value)
    const next = event.key === "ArrowUp" ? Math.min(stops.length - 1, at + 1) : Math.max(0, at - 1)
    _snap.value = stops[next] ?? _snap.value
    return
  }
  const el = _panelEl.value
  if (!el) {
    return
  }
  const headerPx = headerHeightPx()
  // Stepping out of minimized starts above the landing zone: from
  // the header itself one step would land back inside it and the
  // panel could never grow by keyboard.
  const current = _minimized.value
    ? headerPx + PANEL_MINIMIZE_SLOP_PX
    : el.getBoundingClientRect().height
  const delta = event.key === "ArrowUp" ? PANEL_KEY_STEP_PX : -PANEL_KEY_STEP_PX
  settleDrag(clampPanelDragHeightPx(current + delta, window.innerHeight, headerPx), headerPx)
}

function onHandleDblClick(): void {
  // Double-click resets the wider layouts to the natural height,
  // the chart pane handles' reset gesture.
  if (isPhone.value) {
    return
  }
  _minimized.value = false
  _customHeightPx.value = undefined
}

const testerSelection = useTesterSelectionStore()

// The chart blends out every governed strategy but the picked one,
// so it needs the same resolved answer the panel renders — the
// resolved key, not the raw stored pick, because a removed
// strategy's pick falls back here first and the chart must follow
// the fallback, not the stale key.
// A standalone pick governs nothing on the chart: while it is the
// active tester the chart shows every governed strategy again,
// because blending follows the panel's pick and the standalone is
// not one of the chart's strategies.
watch(
  () => {
    const active = _activeTester.value
    const standaloneActive = active?.standalone === true
    return {
      layoutId: props.layoutId,
      strategyKeys: standaloneActive
        ? []
        : _testers.value.filter((tester) => !tester.standalone).map((tester) => tester.key),
      activeStrategyKey: standaloneActive ? undefined : active?.key,
    }
  },
  (state) => {
    testerSelection.publish(state.layoutId, state.strategyKeys, state.activeStrategyKey)
  },
  { immediate: true },
)

// An unmounted panel governs nothing: with no entries there is no
// tester pick on screen for the chart to follow.
onBeforeUnmount(() => {
  testerSelection.clear()
})

// With a single section the panel is exactly what it was before
// tabs: the section itself, no tab bar competing for the phone's
// height.
const _showTabs = computed(() => _sections.value.length > 1)

// One chart strategy and nothing saved needs no picker: its tester
// already heads itself with the strategy's name. The dropdown exists
// for choosing between several, as in TradingView's tester.
const _showStrategySelect = computed(() => _picker.value.showPicker)

const _tabButtons = ref<(HTMLButtonElement | undefined)[]>([])

function bindTabButton(index: number, el: unknown): void {
  _tabButtons.value[index] =
    el !== null && typeof el === "object" && "focus" in el ? (el as HTMLButtonElement) : undefined
}

function selectSection(key: string): void {
  persistSelection({ ..._selection.value, sectionKey: key })
}

// The tables tabs are captioned with the view name alone, so the
// accessible name carries the script whose tables the tab opens.
function tablesTabName(key: string): string {
  const entry = _tablesEntries.value.find((candidate) => candidate.key === key)
  return entry ? t("pine.panel.tablesTab", { name: entry.name }) : t("pine.panel.tablesTabFallback")
}

function onTabKeydown(event: KeyboardEvent): void {
  const at = _sections.value.findIndex((section) => section.key === _activeSectionKey.value)
  let next: number | undefined
  if (event.key === "ArrowRight") {
    next = (at + 1) % _sections.value.length
  } else if (event.key === "ArrowLeft") {
    next = (at - 1 + _sections.value.length) % _sections.value.length
  } else if (event.key === "Home") {
    next = 0
  } else if (event.key === "End") {
    next = _sections.value.length - 1
  }
  if (next === undefined) {
    return
  }
  event.preventDefault()
  const target = _sections.value[next]
  if (!target) {
    return
  }
  selectSection(target.key)
  _tabButtons.value[next]?.focus()
}

// The saved pick the parent is still running: once its standalone
// entry lands in the entries, the pick becomes the stored selection
// like any chart strategy's.
const _pendingSavedKey = ref<string | undefined>(undefined)

watch(_testers, (testers) => {
  const pending = _pendingSavedKey.value
  if (pending !== undefined && testers.some((tester) => tester.key === pending)) {
    _pendingSavedKey.value = undefined
    persistSelection({ ..._selection.value, strategyKey: pending })
  }
})

function onStrategyChange(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (_testers.value.some((tester) => tester.key === value)) {
    persistSelection({ ..._selection.value, strategyKey: value })
    return
  }
  const scriptId = scriptIdFromTesterKey(value)
  if (scriptId !== undefined) {
    _pendingSavedKey.value = value
    emit("pickSaved", scriptId)
  }
}
</script>

<template>
  <section
    ref="_panelEl"
    class="bottom-panel flex min-w-0 flex-col gap-2"
    data-testid="tester-panel"
    :data-snap="isPhone ? _snap : undefined"
    :data-minimized="_isMinimized ? 'true' : undefined"
    :data-custom-height="
      !isPhone && !_minimized && _customHeightPx !== undefined ? 'true' : undefined
    "
    :style="_panelStyle"
    :aria-label="t('pine.panel.bottomPanel')"
  >
    <div
      ref="_handleEl"
      class="panel-resize-handle"
      :class="{ 'is-dragging': _dragging }"
      role="separator"
      aria-orientation="horizontal"
      tabindex="0"
      data-testid="bottom-panel-resize-handle"
      :aria-label="t('pine.panel.snapHandle')"
      @pointerdown="onHandlePointerDown"
      @pointermove="onHandlePointerMove"
      @pointerup="onHandlePointerUp"
      @pointercancel="onHandlePointerUp"
      @click="onHandleClick"
      @keydown="onHandleKeydown"
      @dblclick="onHandleDblClick"
      @contextmenu.prevent
    >
      <span class="panel-resize-grip" aria-hidden="true" />
    </div>
    <div
      v-if="_showTabs"
      role="tablist"
      :aria-label="t('pine.panel.views')"
      class="flex flex-wrap gap-1"
      data-testid="bottom-panel-tabs"
      @keydown="onTabKeydown"
    >
      <button
        v-for="(section, index) in _sections"
        :key="section.key"
        :ref="(el) => bindTabButton(index, el)"
        type="button"
        role="tab"
        class="flex min-h-8 min-w-0 items-center gap-1 rounded border px-2 py-1 text-[12px] outline-none focus:border-accent"
        :class="
          section.key === _activeSectionKey
            ? 'border-accent bg-surface-muted text-fg'
            : 'border-border text-muted'
        "
        :data-testid="`bottom-panel-tab-${index}`"
        :aria-selected="section.key === _activeSectionKey"
        :aria-label="
          section.kind === 'tester' ? t('pine.panel.strategyTesterTab') : tablesTabName(section.key)
        "
        :tabindex="section.key === _activeSectionKey ? 0 : -1"
        @click="selectSection(section.key)"
      >
        <PhChartLineUp v-if="section.kind === 'tester'" :size="14" aria-hidden="true" />
        <PhTable v-else :size="14" aria-hidden="true" />
        <span class="max-w-40 truncate">{{ section.label }}</span>
      </button>
    </div>
    <template v-if="_activeSection?.kind === 'tester'">
      <div v-if="_showStrategySelect" class="flex items-center gap-2">
        <span class="text-[12px] text-muted" aria-hidden="true">{{
          t("pine.panel.strategy")
        }}</span>
        <select
          :value="_activeTester?.key"
          data-testid="tester-strategy-select"
          :aria-label="t('pine.panel.activeStrategy')"
          class="h-8 min-w-0 rounded-md border border-border bg-surface-muted px-1.5 py-0 text-[13px] text-fg"
          @change="onStrategyChange"
        >
          <template v-if="_picker.savedOptions.length > 0">
            <optgroup v-if="_picker.chartOptions.length > 0" :label="t('pine.panel.onChart')">
              <option v-for="option in _picker.chartOptions" :key="option.key" :value="option.key">
                {{ option.name }}
              </option>
            </optgroup>
            <optgroup :label="t('pine.panel.savedScripts')">
              <option v-for="option in _picker.savedOptions" :key="option.key" :value="option.key">
                {{ option.name }}
              </option>
            </optgroup>
          </template>
          <option
            v-for="option in _picker.chartOptions"
            v-else
            :key="option.key"
            :value="option.key"
          >
            {{ option.name }}
          </option>
        </select>
      </div>
      <p
        v-if="props.standaloneNote"
        class="text-[12px] text-muted"
        data-testid="tester-standalone-note"
      >
        {{ props.standaloneNote }}
      </p>
      <p v-else-if="!_activeTester" class="text-[12px] text-muted" data-testid="tester-picker-hint">
        {{ t("pine.panel.pickerHint") }}
      </p>
      <StrategyTester
        v-if="_activeTester"
        :heading="_activeTester.name"
        :result="_activeTester.result"
        :candles="_activeTester.candles"
        :timeframe="_activeTester.timeframe"
        :symbol-id="_activeTester.symbolId"
        :source="_activeTester.source"
        :tester-range="
          _activeTester.standalone ? undefined : (_activeTester.testerRange ?? DEFAULT_TESTER_RANGE)
        "
        :tester-properties="_activeTester.testerProperties"
        :script-source="_activeTester.scriptSource"
        :symbol="_activeTester.symbol"
        :wfo-config="_activeTester.standalone ? undefined : _activeTester.wfoConfig"
        :wfo-result-summary="_activeTester.standalone ? undefined : _activeTester.wfoResultSummary"
        @range-change="emit('testerRangeChange', _activeTester.key, $event)"
        @properties-change="emit('testerPropertiesChange', _activeTester.key, $event)"
        @wfo-config-change="emit('testerWfoConfigChange', _activeTester.key, $event)"
        @wfo-result-summary-change="emit('testerWfoResultSummaryChange', _activeTester.key, $event)"
      />
    </template>
    <PineTables
      v-else-if="_activeSection?.kind === 'tables' && _activeTables"
      :heading="_activeTables.name"
      :tables="_activeTables.tables"
    />
  </section>
</template>

<style scoped>
/* The handle is the panel's header bar: the drag target that
   resizes the panel on every layout, and all that remains visible
   of it in the minimized state. It follows the chart pane resize
   handles' shape (a centred grip that lights up on hover, focus
   and drag); the visible grip stays slim while the full row is
   the grab area, so the bar reads quiet but is easy to catch.
   touch-action stays off so a drag is never stolen by scrolling. */
.panel-resize-handle {
  display: flex;
  height: 24px;
  flex: none;
  align-items: center;
  justify-content: center;
  cursor: row-resize;
  touch-action: none;
  user-select: none;
  -webkit-touch-callout: none;
}

.panel-resize-grip {
  width: 32px;
  height: 3px;
  border-radius: 999px;
  background: var(--color-border);
}

.panel-resize-handle:hover .panel-resize-grip,
.panel-resize-handle:focus-visible .panel-resize-grip,
.panel-resize-handle.is-dragging .panel-resize-grip {
  background: var(--color-accent);
}

.panel-resize-handle:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: -2px;
}

/* Minimized: everything but the header bar leaves, so the chart
   gets the whole column back and the panel is one drag or tap
   away. */
.bottom-panel[data-minimized="true"] > :not(.panel-resize-handle) {
  display: none;
}

@media (min-width: 769px) {
  /* A user-dragged height caps the panel and the panel scrolls as
     one region inside it; the tester's own scroll cap governs only
     the natural, un-resized panel. */
  .bottom-panel[data-custom-height="true"] {
    overflow-y: auto;
  }
}

@media (max-width: 768px) {
  /* The panel is a bottom sheet in the flow of the fixed phone
     viewport: the pane area flexes around whatever height the
     sheet's snap leaves it. Compact keeps the chart the larger
     half of the screen; expanded gives the panel room to read.
     Past the snap height the panel scrolls internally, so its
     content can never push the chart into a strip. */
  .bottom-panel {
    flex: none;
    gap: 4px;
    max-height: 40dvh;
    overflow-y: auto;
  }

  .bottom-panel[data-snap="expanded"] {
    max-height: 75dvh;
  }

  /* Minimized lifts the sheet's own cap: with the content hidden
     the panel is exactly its handle bar, nothing to scroll. */
  .bottom-panel[data-snap="minimized"] {
    max-height: none;
    overflow-y: visible;
  }
}
</style>
