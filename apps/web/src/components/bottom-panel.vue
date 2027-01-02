<script setup lang="ts">
import { PhChartLineUp, PhEyeSlash, PhTable } from '@phosphor-icons/vue'
import { from } from 'super-result'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { type PineInputValue } from '@dachart/shared/pine-input-value.type.js'
import { type PineTradeView } from '@dachart/shared/pine-trade-view.interface.js'
import type { TesterProperties } from '@dachart/shared/tester-properties.js'
import type { WfoConfig, WfoResultSummary } from '@dachart/shared/wfo.js'
import { type WfoApplyRequest } from '../pine/wfo-apply-request.interface'
import { DEFAULT_TESTER_RANGE, type TesterRangeSelection } from '@dachart/shared/tester-range.js'
import {
  buildPanelSections,
  EMPTY_PANEL_SELECTION,
  panelSelectionStorageKey,
  parsePanelSelection,
  resolveSelectedKey,
  serializePanelSelection,
} from '../pine/bottom-panel-sections.js'
import { type PanelSelection } from '../pine/panel-selection.interface.js'
import { useActiveStrategyStore } from '../stores/active-strategy-store'
import { useLayoutMode } from '../composables/use-layout-mode.js'
import { usePanelResize } from '../composables/use-panel-resize.js'
import { allTestersEyeHidden, resolveTesterCandidateKey } from '../pine/tester-candidates.js'
import type { TablesPanelEntry } from './tables-panel-entry.interface.js'
import type { TesterPanelEntry } from './tester-panel-entry.interface.js'
import PineTables from './pine-tables.vue'
export type { TablesPanelEntry } from './tables-panel-entry.interface'
export type { TesterPanelEntry } from './tester-panel-entry.interface'
import StrategyTester from './strategy-tester.vue'
import type { BottomPanelEntry } from './bottom-panel-entry.type.js'

interface Props {
  entries: readonly BottomPanelEntry[]
  /** The layout the entries belong to; the panel's selection is
   * remembered per layout, so it needs the layout's identity. */
  layoutId?: string | undefined
}

const props = defineProps<Props>()

const { t } = useI18n()

const emit = defineEmits<{
  testerRangeChange: [key: string, range: TesterRangeSelection]
  testerPropertiesChange: [key: string, properties: TesterProperties]
  testerTradeSelect: [key: string, trade: PineTradeView]
  testerWfoConfigChange: [key: string, config: WfoConfig]
  testerWfoResultSummaryChange: [key: string, summary: WfoResultSummary]
  testerWfoApplyInputs: [key: string, request: WfoApplyRequest]
  testerWfoPreviewInputs: [key: string, inputs: Readonly<Record<string, PineInputValue>>]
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

// The strategy pick is the layout's active strategy and lives in
// its own store (the chart panes read it too); this panel's record
// keeps only the open section, plus a mirror of the pick in its
// legacy field so the record the pick used to live in stays whole.
const activeStrategy = useActiveStrategyStore()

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
    window.localStorage.setItem(
      panelSelectionStorageKey(layoutId),
      serializePanelSelection({
        sectionKey: next.sectionKey,
        strategyKey: activeStrategy.pickFor(layoutId),
      }),
    )
  })
}

const _testers = computed(() =>
  props.entries.filter((entry): entry is TesterPanelEntry => entry.kind === 'tester'),
)

// The tester's candidates are the strategies the legend eye left
// visible (see tester-candidates.ts): eye-hiding is the only way a
// strategy leaves the tester. The pick among them is the chart's
// one active strategy — it also decides whose labels the chart
// draws (see active-strategy.ts), but candidacy itself still
// answers to the eye alone.
const _visibleTesters = computed(() => _testers.value.filter((tester) => tester.hidden !== true))

// The heading menu's choices are the candidate entries themselves:
// the visible strategies on the chart, in chart order.
const _strategyOptions = computed(() =>
  _visibleTesters.value.map((tester) => ({ key: tester.key, name: tester.name })),
)
const _tablesEntries = computed(() =>
  props.entries.filter((entry): entry is TablesPanelEntry => entry.kind === 'tables'),
)

// The tester section exists when the chart carries a strategy —
// even when every strategy is eye-hidden, so the section can show
// its empty state instead of disappearing as if none existed.
const _sections = computed(() =>
  buildPanelSections(_testers.value.length > 0, _tablesEntries.value),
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

// The displayed strategy resolves among the candidates: the
// stored pick while its strategy stays visible, else the first
// visible one — so eye-hiding the displayed strategy falls back
// on the next render, and with none visible there is no active
// tester and the section renders its empty state.
const _activeTester = computed(() => {
  const key = resolveTesterCandidateKey(_testers.value, activeStrategy.pickFor(props.layoutId))
  return _visibleTesters.value.find((tester) => tester.key === key)
})

const _allTestersHidden = computed(() => allTestersEyeHidden(_testers.value))

const _activeTables = computed(() =>
  _tablesEntries.value.find((entry) => entry.key === _activeSectionKey.value),
)

const { isPhone } = useLayoutMode()

const _panelEl = ref<HTMLElement | undefined>(undefined)
const _handleEl = ref<HTMLElement | undefined>(undefined)
const {
  snap: _snap,
  customHeightPx: _customHeightPx,
  minimized: _minimized,
  dragging: _dragging,
  isMinimized: _isMinimized,
  panelStyle: _panelStyle,
  onHandlePointerDown,
  onHandlePointerMove,
  onHandlePointerUp,
  onHandleClick,
  onHandleKeydown,
  onHandleDblClick,
} = usePanelResize(_panelEl, _handleEl, isPhone)

// With a single section the panel is exactly what it was before
// tabs: the section itself, no tab bar competing for the phone's
// height.
const _showTabs = computed(() => _sections.value.length > 1)

const _tabButtons = ref<Array<HTMLButtonElement | undefined>>([])

function bindTabButton(index: number, el: unknown): void {
  _tabButtons.value[index] =
    el !== null && typeof el === 'object' && 'focus' in el ? (el as HTMLButtonElement) : undefined
}

function selectSection(key: string): void {
  persistSelection({ ..._selection.value, sectionKey: key })
}

// A heading pick writes the layout's active strategy in its
// store; the panel re-renders from the picked entry's stored run
// and the chart panes re-render whose labels draw, so switching
// strategies never re-runs one.
function selectStrategy(key: string): void {
  activeStrategy.setPick(props.layoutId, key)
}

// The WFO workspace is a long form with its own run state; at the
// sheet's compact snap (40dvh) only a slice of it shows and its
// actions sit far below the fold, which reads as "the job cannot
// be managed here". Opening WFO therefore raises the sheet to its
// expanded stop, where the form and its sticky action bar have
// room to work. The wider layouts have no snaps and ignore this.
function onTesterWfoOpenChange(open: boolean): void {
  if (open && isPhone.value) {
    _snap.value = 'expanded'
  }
}

// The WFO routing seam: an optimiser event names the tester
// entry it belongs to (a background job's own entry), and only
// an event without a key — a standalone tester's own action —
// falls back to the entry this panel currently shows.
function onWfoResultSummaryChange(key: string | undefined, summary: WfoResultSummary): void {
  const active = _activeTester.value
  if (active !== undefined) {
    emit('testerWfoResultSummaryChange', key ?? active.key, summary)
  }
}

function onWfoApplyInputs(key: string | undefined, request: WfoApplyRequest): void {
  const active = _activeTester.value
  if (active !== undefined) {
    emit('testerWfoApplyInputs', key ?? active.key, request)
  }
}

function onWfoPreviewInputs(
  key: string | undefined,
  inputs: Readonly<Record<string, PineInputValue>>,
): void {
  const active = _activeTester.value
  if (active !== undefined) {
    emit('testerWfoPreviewInputs', key ?? active.key, inputs)
  }
}

// The tables tabs are captioned with the view name alone, so the
// accessible name carries the script whose tables the tab opens.
function tablesTabName(key: string): string {
  const entry = _tablesEntries.value.find((candidate) => candidate.key === key)
  return entry ? t('pine.panel.tablesTab', { name: entry.name }) : t('pine.panel.tablesTabFallback')
}

function onTabKeydown(event: KeyboardEvent): void {
  const at = _sections.value.findIndex((section) => section.key === _activeSectionKey.value)
  let next: number | undefined
  if (event.key === 'ArrowRight') {
    next = (at + 1) % _sections.value.length
  } else if (event.key === 'ArrowLeft') {
    next = (at - 1 + _sections.value.length) % _sections.value.length
  } else if (event.key === 'Home') {
    next = 0
  } else if (event.key === 'End') {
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
        class="flex min-h-8 min-w-0 items-center gap-1 rounded border px-2 py-1 text-label outline-none focus:border-accent"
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
      <StrategyTester
        v-if="_activeTester"
        :heading="_activeTester.name"
        :strategies="_strategyOptions"
        :active-strategy-key="_activeTester.key"
        :result="_activeTester.result"
        :candles="_activeTester.candles"
        :timeframe="_activeTester.timeframe"
        :symbol-id="_activeTester.symbolId"
        :source="_activeTester.source"
        :market-source="_activeTester.marketSource"
        :tester-range="_activeTester.testerRange ?? DEFAULT_TESTER_RANGE"
        :tester-properties="_activeTester.testerProperties"
        :coverage="_activeTester.coverage"
        :loading="_activeTester.loading"
        :script-source="_activeTester.scriptSource"
        :symbol="_activeTester.symbol"
        :wfo-config="_activeTester.standalone ? undefined : _activeTester.wfoConfig"
        :wfo-result-summary="_activeTester.standalone ? undefined : _activeTester.wfoResultSummary"
        :instance-key="_activeTester.standalone ? undefined : _activeTester.key"
        :instance-inputs="_activeTester.instanceInputs"
        @range-change="emit('testerRangeChange', _activeTester.key, $event)"
        @properties-change="emit('testerPropertiesChange', _activeTester.key, $event)"
        @trade-select="emit('testerTradeSelect', _activeTester.key, $event)"
        @strategy-change="selectStrategy"
        @wfo-config-change="emit('testerWfoConfigChange', _activeTester.key, $event)"
        @wfo-result-summary-change="onWfoResultSummaryChange"
        @wfo-apply-inputs="onWfoApplyInputs"
        @wfo-preview-inputs="onWfoPreviewInputs"
        @wfo-open-change="onTesterWfoOpenChange"
      />
      <!-- Every strategy on the chart is eye-hidden: the tester
           shows this empty state instead of a stale run of a
           strategy the user just hid, or vanishing altogether. -->
      <section
        v-else-if="_allTestersHidden"
        class="flex min-w-0 items-center gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-3 text-label text-muted"
        data-testid="tester-all-hidden"
      >
        <PhEyeSlash :size="16" aria-hidden="true" class="shrink-0" />
        <p>{{ t('tester.allHidden') }}</p>
      </section>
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
   and drag); the bar is 16px — the full row is the grab area and a
   tap toggles the snap, so the slim bar stays easy to catch while
   it costs the phone layout as little height as a header can.
   touch-action stays off so a drag is never stolen by scrolling. */
.panel-resize-handle {
  display: flex;
  height: 16px;
  flex: none;
  align-items: center;
  justify-content: center;
  cursor: row-resize;
  touch-action: none;
  user-select: none;
  -webkit-touch-callout: none;
}

.panel-resize-grip {
  width: 24px;
  height: 2px;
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
.bottom-panel[data-minimized='true'] > :not(.panel-resize-handle) {
  display: none;
}

@media (min-width: 769px) {
  /* A user-dragged height caps the panel and the panel scrolls as
     one region inside it; the tester's own scroll cap governs only
     the natural, un-resized panel. */
  .bottom-panel[data-custom-height='true'] {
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
    /* The sheet scrolls vertically only. With overflow-y: auto
       the x axis would otherwise compute to auto as well, making
       the sheet a two-axis scroll container: any content a few
       pixels too wide (the tester header was ~70px over) could
       then be left horizontally scrolled by a sideways pan or a
       focus scroll-into-view, rendering the whole panel shifted
       left with its left edge clipped (Simon's 2026-12-30
       screenshot). Clipping the x axis means no scrollLeft state
       can exist or be restored here. */
    overflow-x: clip;
  }

  .bottom-panel[data-snap='expanded'] {
    max-height: 75dvh;
  }

  /* Minimized lifts the sheet's own cap: with the content hidden
     the panel is exactly its handle bar, nothing to scroll. */
  .bottom-panel[data-snap='minimized'] {
    max-height: none;
    overflow-y: visible;
  }
}
</style>
