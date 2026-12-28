<script setup lang="ts">
import { PhChartLineUp, PhTable } from "@phosphor-icons/vue"
import { from } from "super-result"
import { computed, onBeforeUnmount, ref, watch } from "vue"

import type { CandleSource } from "../../shared/candle.js"
import type { PineCandle, PineRunResult, PineTableView } from "../../shared/pine.js"
import {
  buildPanelSections,
  EMPTY_PANEL_SELECTION,
  panelSelectionStorageKey,
  parsePanelSelection,
  resolveSelectedKey,
  serializePanelSelection,
  type PanelSelection,
} from "../pine/bottom-panel-sections.js"
import { buildTesterPicker, scriptIdFromTesterKey } from "../pine/tester-picker.js"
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
   * A run the tester picker started for a saved script that is not
   * plotted on the chart. Standalone entries never govern the chart,
   * so the tester-selection publishing skips them.
   */
  readonly standalone?: boolean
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

const emit = defineEmits<{ pickSaved: [scriptId: string] }>()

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
    class="bottom-panel flex min-w-0 flex-col gap-2"
    data-testid="tester-panel"
    aria-label="Bottom panel"
  >
    <div
      v-if="_showTabs"
      role="tablist"
      aria-label="Bottom panel views"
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
        class="flex min-w-0 items-center gap-1 rounded border px-2 py-1 text-[12px] outline-none focus:border-accent"
        :class="
          section.key === _activeSectionKey
            ? 'border-accent bg-surface-muted text-fg'
            : 'border-border text-muted'
        "
        :data-testid="`bottom-panel-tab-${index}`"
        :aria-selected="section.key === _activeSectionKey"
        :aria-label="section.kind === 'tester' ? 'Strategy Tester' : `Tables: ${section.label}`"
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
        <span class="text-[12px] text-muted" aria-hidden="true">Strategy</span>
        <select
          :value="_activeTester?.key"
          data-testid="tester-strategy-select"
          aria-label="Active strategy"
          class="h-8 min-w-0 rounded-md border border-border bg-surface-muted px-1.5 py-0 text-[13px] text-fg"
          @change="onStrategyChange"
        >
          <template v-if="_picker.savedOptions.length > 0">
            <optgroup v-if="_picker.chartOptions.length > 0" label="On chart">
              <option v-for="option in _picker.chartOptions" :key="option.key" :value="option.key">
                {{ option.name }}
              </option>
            </optgroup>
            <optgroup label="Saved scripts">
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
        Pick a saved strategy above to run the tester on the current symbol and timeframe.
      </p>
      <StrategyTester
        v-if="_activeTester"
        :heading="_activeTester.name"
        :result="_activeTester.result"
        :candles="_activeTester.candles"
        :timeframe="_activeTester.timeframe"
        :symbol-id="_activeTester.symbolId"
        :source="_activeTester.source"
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
@media (max-width: 768px) {
  /* The panel takes exactly its content height out of the fixed
     phone viewport the pane area flexes into, capped so a stack of
     content can never starve the chart: past the cap the panel
     scrolls internally and the panes keep the rest. */
  .bottom-panel {
    flex: none;
    max-height: 58dvh;
    overflow-y: auto;
  }
}
</style>
