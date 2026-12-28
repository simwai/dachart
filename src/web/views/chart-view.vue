<script setup lang="ts">
import {
  PhBell,
  PhChartLine,
  PhChartLineUp,
  PhCheck,
  PhCode,
  PhDotsThreeVertical,
  PhFilePlus,
  PhFolderOpen,
  PhGearSix,
  PhListBullets,
  PhPlugsConnected,
  PhPlus,
  PhSignOut,
  PhSlidersHorizontal,
  PhTrash,
  PhX,
} from "@phosphor-icons/vue"
import { computed, onMounted, onUnmounted, ref, watch } from "vue"

import {
  FUNDING_SOURCES,
  sourceDisplayName,
  timeframeMs,
  type SymbolRef,
} from "../../shared/candle.js"
import { PINE_PROTOCOL_VERSION, toPineTimeframe, type PineRunResult } from "../../shared/pine.js"
import {
  gridColumns,
  LEGACY_STUDY_ID,
  MAX_PANES,
  studiesOfPane,
  type PaneState,
  type PaneStudyInstance,
} from "../../shared/layout.js"
import AppButton from "../components/app-button.vue"
import BottomPanel, {
  type BottomPanelEntry,
  type TablesPanelEntry,
  type TesterPanelEntry,
} from "../components/bottom-panel.vue"
import ChartPane from "../components/chart-pane.vue"
import LayoutBar from "../components/layout-bar.vue"
import PineEditor from "../components/pine-editor.vue"
import ReplayBar from "../components/replay-bar.vue"
import WatchlistPanel from "../components/watchlist-panel.vue"
import { useLayoutMode } from "../composables/use-layout-mode"
import { usePendingView } from "../composables/use-pending-view"
import AlertsView from "./alerts-view.vue"
import McpView from "./mcp-view.vue"
import ResultsView from "./results-view.vue"
import { EDITOR_THEMES } from "../pine/editor-themes"
import { closedRunCandles } from "../pine/replay"
import { runPaneStudies } from "../pine/run-pane-studies"
import { collectTableTabs } from "../pine/table-grid"
import { savedTesterKey } from "../pine/tester-picker"
import { useAuthStore } from "../stores/auth-store"
import { useDrawingStore } from "../stores/drawing-store"
import { useLayoutStore } from "../stores/layout-store"
import { useMarketStore } from "../stores/market-store"
import { usePineStore } from "../stores/pine-store"
import { useReplayStore } from "../stores/replay-store"
import { useSettingsStore } from "../stores/settings-store"
import { useWatchlistStore } from "../stores/watchlist-store"

const auth = useAuthStore()
const layout = useLayoutStore()
const drawing = useDrawingStore()
const market = useMarketStore()
const watchlist = useWatchlistStore()
const pine = usePineStore()
const replay = useReplayStore()
const settings = useSettingsStore()
const { mode: _layoutMode, isPhone: _isPhone, isDesktop: _isDesktop } = useLayoutMode()

const _activePane = ref(0)

// Study removal and settings stay with the pane component that owns
// the applied results and the settings sheet; the phone menu reaches
// them through these handles instead of duplicating the flows.
interface PaneStudyActions {
  removeStudy: (instanceId: string) => void
  openStudySettings: (instanceId: string) => void
}

const _paneActions = new Map<number, PaneStudyActions>()

function bindPaneActions(index: number, el: unknown): void {
  if (el !== null && typeof el === "object" && "removeStudy" in el && "openStudySettings" in el) {
    _paneActions.set(index, el as PaneStudyActions)
  } else {
    _paneActions.delete(index)
  }
}

const _activeStudies = computed(() => {
  const pane = layout.panes[_activePane.value]
  return pane ? studiesOfPane(pane) : []
})

// The bottom panel answers to the panes on screen: on a phone that
// is the active pane alone, on wider layouts every visible pane. The
// runs themselves stay in the pine store, where the panes put them;
// the panel only reads them back out per pane and study -- one tester
// entry per strategy, and one tables entry per script whose run
// produced tables.
const _panelEntries = computed<readonly BottomPanelEntry[]>(() => {
  const testers: TesterPanelEntry[] = []
  const applied: { key: string; name: string; result: PineRunResult }[] = []
  const paneIndexes = _isPhone.value ? [_activePane.value] : layout.panes.map((_, index) => index)
  for (const index of paneIndexes) {
    const pane = layout.panes[index]
    if (!pane) {
      continue
    }
    for (const study of studiesOfPane(pane)) {
      const entry = pine.appliedInstance(index, studyInstanceId(study))
      if (!entry) {
        continue
      }
      const key = `${index}:${studyInstanceId(study)}`
      applied.push({ key, name: entry.result.meta?.title ?? study.name, result: entry.result })
      if (entry.result.meta?.kind === "strategy") {
        testers.push({
          kind: "tester",
          key,
          name: entry.result.meta.title,
          result: entry.result,
          candles: entry.candles,
          timeframe: pane.timeframe,
          symbolId: FUNDING_SOURCES.includes(pane.source) ? pane.symbolId : undefined,
          source: FUNDING_SOURCES.includes(pane.source) ? pane.source : undefined,
        })
      }
    }
  }
  const tables: TablesPanelEntry[] = collectTableTabs(applied).map((tab) => ({
    kind: "tables",
    // A strategy with tables earns both entries; the prefix keeps
    // its two tab keys apart.
    key: `tables:${tab.key}`,
    name: tab.name,
    tables: tab.tables,
  }))
  const entries: BottomPanelEntry[] = [...testers, ...tables]
  if (_standaloneTester.value !== undefined) {
    entries.splice(testers.length, 0, _standaloneTester.value)
  }
  return entries
})

const _standaloneTester = ref<TesterPanelEntry | undefined>(undefined)
const _standaloneNote = ref<string | undefined>(undefined)

// Saved scripts the tester picker offers below the chart's own
// strategies: a script already running on a visible pane is not
// offered twice.
const _savedScriptOptions = computed(() => {
  const paneIndexes = _isPhone.value ? [_activePane.value] : layout.panes.map((_, index) => index)
  const onChart = new Set<string>()
  for (const index of paneIndexes) {
    const pane = layout.panes[index]
    if (!pane) {
      continue
    }
    for (const study of studiesOfPane(pane)) {
      if (study.scriptId !== undefined) {
        onChart.add(study.scriptId)
      }
    }
  }
  return pine.scripts
    .filter((script) => !onChart.has(script.id))
    .map((script) => ({ id: script.id, name: script.name }))
})

/**
 * Run a saved script for the tester alone: the run is marked as a
 * bare pane run, so its result lands under a one-off id the layout
 * never references and nothing is plotted; the tester entry is
 * assembled here from the run instead. The run follows the house
 * candle rules -- closed bars only, ending at the replay cutoff
 * while a replay runs.
 */
async function runSavedStrategy(scriptId: string): Promise<void> {
  const token = auth.accessToken
  const script = pine.scripts.find((entry) => entry.id === scriptId)
  const pane = layout.panes[_activePane.value]
  if (!token || !script || !pane) {
    return
  }
  _standaloneNote.value = undefined
  await market.loadSeries(token, pane)
  const pineTimeframe = toPineTimeframe(pane.timeframe)
  if (!pineTimeframe) {
    return
  }
  const barMs = timeframeMs(pane.timeframe) ?? 0
  const candles = closedRunCandles(
    market.seriesFor(pane),
    barMs,
    Date.now(),
    replay.active ? replay.cutoffMs : undefined,
  )
  if (candles.length === 0) {
    _standaloneNote.value = `No closed bars for ${pane.symbolId} yet, so ${script.name} cannot run.`
    return
  }
  pine.setTargetPane(_activePane.value)
  pine.markRunPane(_activePane.value)
  await pine.run({
    protocolVersion: PINE_PROTOCOL_VERSION,
    source: script.source,
    symbol: pane.symbolId,
    timeframe: pineTimeframe,
    candles,
    inputs: {},
  })
  const result = pine.result
  if (pine.status !== "done" || !result) {
    _standaloneNote.value = pine.error ?? `${script.name} could not be run.`
    return
  }
  if (result.meta?.kind !== "strategy") {
    _standaloneTester.value = undefined
    _standaloneNote.value = `${script.name} is an indicator, not a strategy, so the tester has nothing to compute for it.`
    return
  }
  _standaloneTester.value = {
    kind: "tester",
    key: savedTesterKey(scriptId),
    name: result.meta.title,
    result,
    candles: pine.runCandles,
    timeframe: pane.timeframe,
    symbolId: FUNDING_SOURCES.includes(pane.source) ? pane.symbolId : undefined,
    source: FUNDING_SOURCES.includes(pane.source) ? pane.source : undefined,
    standalone: true,
  }
}

// A standalone result belongs to the pane context it was computed
// in: switching layout, pane, symbol, source or timeframe retires
// it instead of letting it pose as a result for the new context.
watch(
  () => {
    const pane = layout.panes[_activePane.value]
    return pane ? `${_activePane.value}|${pane.symbolId}|${pane.source}|${pane.timeframe}` : ""
  },
  () => {
    _standaloneTester.value = undefined
    _standaloneNote.value = undefined
  },
)

function studyInstanceId(study: PaneStudyInstance): string {
  return study.id ?? LEGACY_STUDY_ID
}
const _settingsOpen = ref(false)
const _watchlistOpen = ref(false)
const _pineOpen = ref(false)
const _resultsOpen = ref(false)
const _mcpOpen = ref(false)
const _alertsOpen = ref(false)
const _actionsOpen = ref(false)
const _sheetOpen = ref(false)
const _loadListOpen = ref(false)
const _sheetNameDraft = ref(layout.name)

const _isCompact = computed(() => _layoutMode.value !== "desktop")
const _overlayOpen = computed(
  () =>
    _settingsOpen.value ||
    _resultsOpen.value ||
    _mcpOpen.value ||
    _alertsOpen.value ||
    _sheetOpen.value ||
    (_isCompact.value && (_watchlistOpen.value || _pineOpen.value || _actionsOpen.value)),
)

const _activePaneState = computed(() => layout.panes[_activePane.value])

// An MCP client can ask DaChart to look at a symbol: the intent lands
// on the active pane, exactly as if the user had picked it there.
usePendingView(
  () => auth.accessToken,
  (view) => {
    layout.updatePane(_activePane.value, {
      symbolId: view.symbolId,
      source: view.source,
      timeframe: view.timeframe,
    })
  },
)

const _sheetSaveText = computed(() => {
  switch (layout.saveState) {
    case "saving":
      return "Saving…"
    case "saved":
      return "Saved"
    case "error":
      return "Save failed"
    default:
      return ""
  }
})

watch(
  () => layout.name,
  (value) => {
    _sheetNameDraft.value = value
  },
)

watch(_isPhone, (phone) => {
  if (!phone) {
    _sheetOpen.value = false
  }
})

watch(_sheetOpen, (open) => {
  if (!open) {
    _loadListOpen.value = false
  }
})

const _gridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${
    _isPhone.value ? 1 : gridColumns(layout.panes.length)
  }, minmax(0, 1fr))`,
}))

const _firstError = computed(
  () => market.error ?? layout.error ?? drawing.error ?? watchlist.error ?? pine.error,
)

/**
 * Re-apply the studies the layout carries, one pane at a time: the
 * shared runner keeps each pane's instances sequential, because the
 * pine store's run state is global.
 */
async function restorePaneStudy(token: string, index: number, pane: PaneState): Promise<void> {
  await runPaneStudies(index, pane, token)
}

let _restoreGeneration = 0

async function restoreStudies(token: string): Promise<void> {
  // A fast layout switch starts a newer restore; the older one must
  // not land its results on the new layout's panes.
  const generation = ++_restoreGeneration
  pine.clearApplied()
  for (const [index, pane] of layout.panes.entries()) {
    if (generation !== _restoreGeneration) {
      return
    }
    await restorePaneStudy(token, index, pane)
  }
}

onMounted(async () => {
  const token = auth.accessToken
  if (!token) {
    return
  }
  await Promise.all([layout.load(token), watchlist.load(token), pine.load(token)])
  if (layout.activeId !== undefined) {
    await drawing.attachLayout(token, layout.activeId)
  }
  pine.setTargetPane(_activePane.value)
  market.connectStream(token)
  market.syncStreams(layout.panes)
  await restoreStudies(token)
})

// Drawings and applied studies follow the active layout: a layout
// switch (or the first save of a fresh layout) attaches the drawing
// store to the new layout id and restores that layout's studies. A
// replay never crosses into the new layout: its cutoff belongs to
// the bars of the one it started on.
watch(
  () => layout.activeId,
  (id, previousId) => {
    const token = auth.accessToken
    if (!token) {
      return
    }
    if (id !== previousId) {
      replay.exit()
      _standaloneTester.value = undefined
      _standaloneNote.value = undefined
    }
    if (id !== undefined && id !== drawing.layoutId) {
      void drawing.attachLayout(token, id)
    }
    if (id !== previousId) {
      void restoreStudies(token)
    }
  },
)

watch(_activePane, (index) => {
  pine.setTargetPane(index)
})

watch(_isDesktop, (desktop) => {
  if (desktop) {
    _watchlistOpen.value = false
    _pineOpen.value = false
    _actionsOpen.value = false
  }
})

watch(
  _overlayOpen,
  (open) => {
    document.body.style.overflow = open ? "hidden" : ""
  },
  { immediate: true },
)

watch(
  () => layout.panes,
  (panes) => {
    market.syncStreams(panes)
    if (_activePane.value >= panes.length) {
      _activePane.value = 0
    }
  },
  { deep: true },
)

// A removed pane can leave the replay anchored past the end of the
// layout; the replay ends instead of stepping a pane that is gone.
watch(
  () => layout.panes.length,
  (length) => {
    if (replay.mode !== "off" && replay.paneIndex >= length) {
      replay.exit()
    }
  },
)

let _replayRerunTimer: ReturnType<typeof setTimeout> | undefined
let _replayRerunInFlight = false
let _replayRerunPending = false

/**
 * Re-run every pane's studies against the replay cutoff (or the full
 * series after an exit). Steps can arrive faster than runs complete —
 * at 10 bars a second they always do — so passes coalesce: a step
 * during a pass only marks that one more pass is owed, and the owed
 * pass reads the then-current cutoff. The charts step instantly; the
 * studies land on the latest cutoff a pass started from.
 */
async function rerunStudiesForReplay(): Promise<void> {
  const token = auth.accessToken
  if (!token) {
    return
  }
  if (_replayRerunInFlight) {
    _replayRerunPending = true
    return
  }
  _replayRerunInFlight = true
  try {
    const cutoff = replay.active ? replay.cutoffMs : undefined
    for (const [index, pane] of layout.panes.entries()) {
      if (studiesOfPane(pane).length > 0) {
        await runPaneStudies(index, pane, token, cutoff)
      }
    }
  } finally {
    _replayRerunInFlight = false
    if (_replayRerunPending) {
      _replayRerunPending = false
      void rerunStudiesForReplay()
    }
  }
}

watch(
  () => [replay.mode, replay.cutoffMs] as const,
  () => {
    if (_replayRerunTimer) {
      clearTimeout(_replayRerunTimer)
    }
    _replayRerunTimer = setTimeout(() => {
      _replayRerunTimer = undefined
      void rerunStudiesForReplay()
    }, 150)
  },
)

function onReplayKeydown(event: KeyboardEvent): void {
  if (replay.mode === "off") {
    return
  }
  const target = event.target instanceof HTMLElement ? event.target : undefined
  // Keys belong to whoever is being typed into or to an open sheet,
  // never to the replay running behind them.
  if (target?.closest('input, textarea, select, [contenteditable="true"]')) {
    return
  }
  if (_overlayOpen.value) {
    return
  }
  if (event.key === "Escape") {
    // While a drawing tool is armed its own Escape handling owns the
    // key (cancel the draft, leave the tool); replay yields.
    if (drawing.tool !== "cursor") {
      return
    }
    event.preventDefault()
    if (replay.picking) {
      replay.cancelPick()
    } else {
      replay.exit()
    }
    return
  }
  if (!replay.active) {
    return
  }
  if (event.key === " ") {
    // A focused button already toggles itself on Space; handling it
    // here too would toggle play twice and land back where it was.
    if (target?.closest("button")) {
      return
    }
    event.preventDefault()
    replay.togglePlay()
  } else if (event.key === "ArrowRight") {
    event.preventDefault()
    replay.stepForward()
  } else if (event.key === "ArrowLeft") {
    event.preventDefault()
    replay.stepBack()
  }
}

function onDrawingHistoryKeydown(event: KeyboardEvent): void {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) {
    return
  }
  const target = event.target instanceof HTMLElement ? event.target : undefined
  // Fields and the Pine editor keep their own undo; an open sheet owns
  // the keyboard while it is up, same as for the replay keys.
  if (target?.closest('input, textarea, select, [contenteditable="true"]')) {
    return
  }
  if (_overlayOpen.value) {
    return
  }
  const key = event.key.toLowerCase()
  if (key === "z" && event.shiftKey) {
    if (drawing.canRedo) {
      event.preventDefault()
      drawing.redo()
    }
  } else if (key === "z") {
    if (drawing.canUndo) {
      event.preventDefault()
      drawing.undo()
    }
  } else if (key === "y") {
    if (drawing.canRedo) {
      event.preventDefault()
      drawing.redo()
    }
  }
}

onMounted(() => {
  window.addEventListener("keydown", onReplayKeydown)
  window.addEventListener("keydown", onDrawingHistoryKeydown)
})

onUnmounted(() => {
  window.removeEventListener("keydown", onReplayKeydown)
  window.removeEventListener("keydown", onDrawingHistoryKeydown)
  if (_replayRerunTimer) {
    clearTimeout(_replayRerunTimer)
  }
  document.body.style.overflow = ""
  market.disconnectStream()
})

function selectPane(index: number): void {
  _activePane.value = index
}

function openSettings(): void {
  _actionsOpen.value = false
  _sheetOpen.value = false
  _alertsOpen.value = false
  _settingsOpen.value = true
}

function openResults(): void {
  _actionsOpen.value = false
  _sheetOpen.value = false
  _settingsOpen.value = false
  _mcpOpen.value = false
  _alertsOpen.value = false
  _resultsOpen.value = true
}

function openMcp(): void {
  _actionsOpen.value = false
  _sheetOpen.value = false
  _settingsOpen.value = false
  _resultsOpen.value = false
  _alertsOpen.value = false
  _mcpOpen.value = true
}

function openAlerts(): void {
  _actionsOpen.value = false
  _sheetOpen.value = false
  _settingsOpen.value = false
  _resultsOpen.value = false
  _mcpOpen.value = false
  _alertsOpen.value = true
}

function onPineRunApplied(): void {
  if (!_isDesktop.value) {
    onTabChart()
  }
}

function onEditStudy(index: number): void {
  _activePane.value = index
  _watchlistOpen.value = false
  _sheetOpen.value = false
  _settingsOpen.value = false
  _resultsOpen.value = false
  _mcpOpen.value = false
  _alertsOpen.value = false
  _pineOpen.value = true
}

function onTabChart(): void {
  _watchlistOpen.value = false
  _pineOpen.value = false
  _sheetOpen.value = false
  _settingsOpen.value = false
  _resultsOpen.value = false
  _mcpOpen.value = false
  _alertsOpen.value = false
}

function onTabWatchlist(): void {
  _pineOpen.value = false
  _sheetOpen.value = false
  _settingsOpen.value = false
  _resultsOpen.value = false
  _mcpOpen.value = false
  _alertsOpen.value = false
  _watchlistOpen.value = !_watchlistOpen.value
}

function onTabPine(): void {
  _watchlistOpen.value = false
  _sheetOpen.value = false
  _settingsOpen.value = false
  _resultsOpen.value = false
  _mcpOpen.value = false
  _alertsOpen.value = false
  _pineOpen.value = !_pineOpen.value
}

function onSheetLoadLayout(id: string): void {
  layout.activate(id)
  _sheetOpen.value = false
}

function onSheetRename(): void {
  const trimmed = _sheetNameDraft.value.trim()
  if (trimmed.length > 0 && trimmed !== layout.name) {
    layout.rename(trimmed)
  } else {
    _sheetNameDraft.value = layout.name
  }
}

// The sheet stays open after a removal: the list is the layout's, so
// the row vanishes in place and further studies can follow in one go.
function onSheetStudyRemove(instanceId: string): void {
  _paneActions.get(_activePane.value)?.removeStudy(instanceId)
}

function onSheetStudySettings(instanceId: string): void {
  const actions = _paneActions.get(_activePane.value)
  _sheetOpen.value = false
  actions?.openStudySettings(instanceId)
}

function onSheetAddPane(): void {
  layout.setPaneCount(layout.panes.length + 1)
  _sheetOpen.value = false
}

function onSheetRemovePane(): void {
  layout.removePane(_activePane.value)
  _sheetOpen.value = false
}

function onSheetNewLayout(): void {
  layout.startNew()
  _sheetOpen.value = false
}

function onSheetDeleteLayout(): void {
  layout.removeActive()
  _sheetOpen.value = false
}

function onWatchlistLoad(ref: SymbolRef): void {
  layout.updatePane(_activePane.value, { symbolId: ref.symbolId, source: ref.source })
  _watchlistOpen.value = false
}

function signOut(): void {
  market.disconnectStream()
  auth.logout()
}
</script>

<template>
  <main
    class="chart-view-main mx-auto flex min-h-screen w-full max-w-[1600px] min-w-0 flex-col gap-1 overflow-x-clip p-2 pt-1"
  >
    <header
      class="app-toolbar flex min-w-0 flex-wrap items-center gap-1.5 px-1 min-[1101px]:h-10 min-[1101px]:flex-nowrap max-[768px]:hidden"
    >
      <h1 class="shrink-0 text-sm font-semibold tracking-tight">DaChart</h1>
      <span class="max-w-44 min-w-0 truncate text-xs text-muted max-[1400px]:hidden">
        {{ auth.user?.email }}
      </span>
      <LayoutBar />
      <div
        class="relative flex shrink-0 items-center gap-1.5 min-[1101px]:hidden max-[768px]:hidden"
      >
        <AppButton
          class="compact-watchlist-button"
          :icon="PhListBullets"
          label="Watchlist"
          testid="watchlist-open"
          @click="_watchlistOpen = true"
        />
        <AppButton
          :icon="PhCode"
          tooltip="Open Pine editor"
          testid="pine-open"
          @click="_pineOpen = true"
        />
        <AppButton
          :icon="PhDotsThreeVertical"
          tooltip="More actions"
          :active="_actionsOpen"
          testid="header-actions"
          @click="_actionsOpen = !_actionsOpen"
        />
        <div
          v-if="_actionsOpen"
          class="absolute top-full right-0 z-50 mt-1 flex w-52 max-w-[calc(100vw-1rem)] flex-col gap-1 rounded-md border border-border bg-surface p-1 shadow-lg"
          data-testid="header-actions-menu"
        >
          <AppButton
            :icon="PhChartLineUp"
            label="Results"
            testid="results-button-compact"
            @click="openResults"
          />
          <AppButton
            :icon="PhBell"
            label="Price alerts"
            testid="alerts-button-compact"
            @click="openAlerts"
          />
          <AppButton
            :icon="PhPlugsConnected"
            label="MCP access"
            testid="mcp-button-compact"
            @click="openMcp"
          />
          <AppButton
            :icon="PhGearSix"
            label="Settings"
            testid="settings-button-compact"
            @click="openSettings"
          />
          <AppButton
            :icon="PhSignOut"
            label="Sign out"
            testid="sign-out-compact"
            @click="signOut"
          />
        </div>
      </div>
      <AppButton
        class="shrink-0 max-[1100px]:hidden"
        :icon="PhChartLineUp"
        tooltip="Results"
        testid="results-button"
        @click="openResults"
      />
      <AppButton
        class="shrink-0 max-[1100px]:hidden"
        :icon="PhBell"
        tooltip="Price alerts"
        testid="alerts-button"
        @click="openAlerts"
      />
      <AppButton
        class="shrink-0 max-[1100px]:hidden"
        :icon="PhPlugsConnected"
        tooltip="MCP access"
        testid="mcp-button"
        @click="openMcp"
      />
      <div class="relative shrink-0 max-[1100px]:hidden">
        <AppButton
          :icon="PhGearSix"
          tooltip="Settings"
          testid="settings-button"
          @click="_settingsOpen = !_settingsOpen"
        />
        <div
          v-if="_settingsOpen && _isDesktop"
          class="absolute right-0 z-10 mt-1 w-64 rounded-md border border-border bg-surface p-2 shadow-lg"
          data-testid="settings-panel"
        >
          <label class="flex flex-col gap-1 text-[13px]">
            <span class="text-muted">Pine editor theme</span>
            <select
              class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-[13px] text-fg"
              :value="settings.editorThemeId"
              data-testid="settings-editor-theme"
              aria-label="Pine editor theme"
              @change="settings.setEditorTheme(($event.target as HTMLSelectElement).value)"
            >
              <option v-for="theme in EDITOR_THEMES" :key="theme.id" :value="theme.id">
                {{ theme.label }}
              </option>
            </select>
          </label>
          <p class="pt-1.5 text-[11px] text-muted">
            Restyles the Pine editor only; the same setting sits in the editor's status bar.
          </p>
        </div>
      </div>
      <AppButton
        class="shrink-0 max-[1100px]:hidden"
        :icon="PhSignOut"
        tooltip="Sign out"
        testid="sign-out"
        @click="signOut"
      />
    </header>
    <section
      v-if="_settingsOpen && !_isDesktop"
      class="fixed inset-x-3 top-16 z-50 max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-md border border-border bg-surface p-3 shadow-lg"
      data-testid="settings-panel"
      aria-label="Settings"
    >
      <div class="mb-2 flex min-h-11 items-center gap-2">
        <h2 class="text-sm font-semibold">Settings</h2>
        <span class="flex-1" />
        <AppButton
          :icon="PhX"
          tooltip="Close settings"
          variant="ghost"
          testid="settings-close"
          @click="_settingsOpen = false"
        />
      </div>
      <label class="flex flex-col gap-1 text-[13px]">
        <span class="text-muted">Pine editor theme</span>
        <select
          class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-[13px] text-fg"
          :value="settings.editorThemeId"
          data-testid="settings-editor-theme"
          aria-label="Pine editor theme"
          @change="settings.setEditorTheme(($event.target as HTMLSelectElement).value)"
        >
          <option v-for="theme in EDITOR_THEMES" :key="theme.id" :value="theme.id">
            {{ theme.label }}
          </option>
        </select>
      </label>
      <p class="pt-1.5 text-[11px] text-muted">
        Restyles the Pine editor only; the same setting sits in the editor's status bar.
      </p>
    </section>
    <p v-if="_firstError" class="px-1 text-sm text-danger" role="alert">
      {{ _firstError }}
    </p>
    <nav
      v-if="_isPhone && layout.panes.length > 1"
      class="grid min-w-0 gap-1"
      :style="{
        gridTemplateColumns: `repeat(${layout.panes.length}, minmax(0, 1fr))`,
      }"
      aria-label="Chart panes"
      data-testid="pane-switcher"
    >
      <button
        v-for="(pane, index) in layout.panes"
        :key="index"
        type="button"
        class="min-h-11 min-w-0 rounded-md border px-2 py-1 text-left"
        :class="
          index === _activePane
            ? 'border-accent bg-surface-muted text-fg'
            : 'border-border bg-surface text-muted'
        "
        :aria-current="index === _activePane ? 'page' : undefined"
        :aria-label="`Show pane ${index + 1}: ${pane.symbolId}, ${pane.timeframe}`"
        :title="`Pane ${index + 1}: ${pane.symbolId} · ${pane.timeframe}`"
        :data-testid="`pane-tab-${index}`"
        @click="selectPane(index)"
      >
        <span class="block truncate text-[13px] font-medium">
          {{ index + 1 }}. {{ pane.symbolId }}
        </span>
        <span class="block truncate text-[11px]">
          {{ pane.timeframe }} · {{ sourceDisplayName(pane.source) }}
        </span>
      </button>
    </nav>
    <div class="pane-area flex min-w-0 items-start gap-2">
      <div class="pane-grid grid min-w-0 flex-1 gap-2" :style="_gridStyle" data-testid="pane-grid">
        <ChartPane
          v-for="(pane, index) in layout.panes"
          v-show="!_isPhone || index === _activePane"
          :key="index"
          :ref="(el) => bindPaneActions(index, el)"
          :index="index"
          :pane="pane"
          :removable="layout.panes.length > 1"
          @activate="_activePane = index"
          @edit-study="onEditStudy(index)"
        />
      </div>
      <WatchlistPanel v-if="_isDesktop" @load="onWatchlistLoad" />
    </div>
    <ReplayBar v-if="replay.mode !== 'off'" />
    <BottomPanel
      v-if="_panelEntries.length > 0 || _savedScriptOptions.length > 0"
      :entries="_panelEntries"
      :layout-id="layout.activeId"
      :saved-scripts="_savedScriptOptions"
      :standalone-note="_standaloneNote"
      @pick-saved="runSavedStrategy"
    />
    <PineEditor v-if="_isDesktop" @applied="onPineRunApplied" />
    <ResultsView v-if="_resultsOpen" @close="_resultsOpen = false" @open-mcp="openMcp" />
    <AlertsView
      v-if="_alertsOpen"
      :initial-symbol-id="_activePaneState?.symbolId"
      :initial-timeframe="_activePaneState?.timeframe"
      @close="_alertsOpen = false"
    />
    <McpView v-if="_mcpOpen" @close="_mcpOpen = false" />
    <WatchlistPanel
      v-if="_watchlistOpen && !_isDesktop"
      overlay
      @load="onWatchlistLoad"
      @close="_watchlistOpen = false"
    />
    <PineEditor
      v-if="_pineOpen && !_isDesktop"
      overlay
      @close="_pineOpen = false"
      @applied="onPineRunApplied"
    />
    <div v-if="_sheetOpen && _isPhone" class="fixed inset-0 z-50">
      <button
        type="button"
        class="absolute inset-0 h-full w-full bg-black/50"
        aria-label="Close menu"
        data-testid="sheet-backdrop"
        @click="_sheetOpen = false"
      />
      <section
        class="absolute inset-x-0 bottom-0 max-h-[82dvh] overflow-y-auto rounded-t-2xl border-t border-border bg-surface p-2"
        data-testid="tools-sheet"
        aria-label="Menu"
      >
        <div class="mb-1 flex min-h-11 items-center gap-2 px-1">
          <h2 class="text-sm font-semibold">Menu</h2>
          <span class="flex-1" />
          <AppButton
            :icon="PhX"
            tooltip="Close menu"
            variant="ghost"
            testid="sheet-close"
            @click="_sheetOpen = false"
          />
        </div>
        <p class="sheet-group-label">Chart</p>
        <button
          type="button"
          class="sheet-row"
          :disabled="layout.panes.length >= MAX_PANES"
          data-testid="sheet-add-pane"
          @click="onSheetAddPane"
        >
          <PhPlus :size="18" aria-hidden="true" />
          Add pane
        </button>
        <button
          v-if="layout.panes.length > 1"
          type="button"
          class="sheet-row"
          data-testid="sheet-remove-pane"
          @click="onSheetRemovePane"
        >
          <PhX :size="18" aria-hidden="true" />
          Remove current pane
        </button>
        <template v-if="_activeStudies.length > 0">
          <p class="sheet-group-label">Studies</p>
          <div
            v-for="study in _activeStudies"
            :key="studyInstanceId(study)"
            class="sheet-row"
            :data-testid="`sheet-study-${studyInstanceId(study)}`"
          >
            <span class="min-w-0 flex-1 truncate">{{ study.name }}</span>
            <AppButton
              :icon="PhSlidersHorizontal"
              tooltip="Study settings"
              variant="ghost"
              :testid="`sheet-study-settings-${studyInstanceId(study)}`"
              @click="onSheetStudySettings(studyInstanceId(study))"
            />
            <AppButton
              :icon="PhX"
              tooltip="Remove study"
              variant="ghost"
              :testid="`sheet-study-remove-${studyInstanceId(study)}`"
              @click="onSheetStudyRemove(studyInstanceId(study))"
            />
          </div>
        </template>
        <p class="sheet-group-label">Layout</p>
        <button
          type="button"
          class="sheet-row"
          data-testid="sheet-load-layout"
          :aria-expanded="_loadListOpen"
          @click="_loadListOpen = !_loadListOpen"
        >
          <PhFolderOpen :size="18" aria-hidden="true" />
          Load layout
          <span class="min-w-0 flex-1 truncate text-right text-[13px] text-muted">
            {{ layout.name }}
          </span>
        </button>
        <template v-if="_loadListOpen">
          <p v-if="layout.layouts.length === 0" class="px-2 py-1 text-[13px] text-muted">
            No saved layouts yet
          </p>
          <button
            v-for="entry in layout.layouts"
            :key="entry.id"
            type="button"
            class="sheet-row pl-9"
            :data-testid="`sheet-load-item-${entry.id}`"
            @click="onSheetLoadLayout(entry.id)"
          >
            <span class="min-w-0 flex-1 truncate">{{ entry.name }}</span>
            <PhCheck v-if="entry.id === layout.activeId" :size="16" aria-hidden="true" />
          </button>
        </template>
        <label class="flex flex-col gap-1 px-2 py-1 text-[13px] text-muted">
          Layout name
          <input
            v-model="_sheetNameDraft"
            type="text"
            aria-label="Layout name"
            data-testid="sheet-layout-name"
            maxlength="60"
            class="w-full min-w-0 rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] text-fg outline-none focus:border-accent"
            @change="onSheetRename"
            @keyup.enter="onSheetRename"
          />
        </label>
        <button
          type="button"
          class="sheet-row"
          data-testid="sheet-layout-new"
          @click="onSheetNewLayout"
        >
          <PhFilePlus :size="18" aria-hidden="true" />
          New layout
        </button>
        <button
          type="button"
          class="sheet-row"
          :disabled="layout.activeId === undefined"
          data-testid="sheet-layout-delete"
          @click="onSheetDeleteLayout"
        >
          <PhTrash :size="18" aria-hidden="true" />
          Delete layout
        </button>
        <p class="sheet-group-label">App</p>
        <button type="button" class="sheet-row" data-testid="sheet-results" @click="openResults">
          <PhChartLineUp :size="18" aria-hidden="true" />
          Results
        </button>
        <button type="button" class="sheet-row" data-testid="sheet-alerts" @click="openAlerts">
          <PhBell :size="18" aria-hidden="true" />
          Price alerts
        </button>
        <button type="button" class="sheet-row" data-testid="sheet-mcp" @click="openMcp">
          <PhPlugsConnected :size="18" aria-hidden="true" />
          MCP access
        </button>
        <button type="button" class="sheet-row" data-testid="sheet-settings" @click="openSettings">
          <PhGearSix :size="18" aria-hidden="true" />
          Settings
        </button>
        <button type="button" class="sheet-row" data-testid="sheet-sign-out" @click="signOut">
          <PhSignOut :size="18" aria-hidden="true" />
          Sign out
        </button>
        <p class="px-2 pt-2 pb-1 text-xs text-muted" data-testid="sheet-info">
          {{ auth.user?.email }}<span v-if="_sheetSaveText"> · {{ _sheetSaveText }}</span>
        </p>
      </section>
    </div>
    <nav
      v-if="_isPhone"
      class="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)]"
      aria-label="Main navigation"
      data-testid="tab-bar"
    >
      <button
        type="button"
        class="tab-button"
        :data-active="!_watchlistOpen && !_pineOpen && !_sheetOpen && !_settingsOpen"
        data-testid="tab-chart"
        @click="onTabChart"
      >
        <PhChartLine :size="22" aria-hidden="true" />
        <span>Chart</span>
      </button>
      <button
        type="button"
        class="tab-button"
        :data-active="_watchlistOpen"
        data-testid="tab-watchlist"
        @click="onTabWatchlist"
      >
        <PhListBullets :size="22" aria-hidden="true" />
        <span>Watchlist</span>
      </button>
      <button
        type="button"
        class="tab-button"
        :data-active="_pineOpen"
        data-testid="tab-pine"
        @click="onTabPine"
      >
        <PhCode :size="22" aria-hidden="true" />
        <span>Pine</span>
      </button>
      <button
        type="button"
        class="tab-button"
        :data-active="_sheetOpen"
        data-testid="tab-menu"
        @click="_sheetOpen = !_sheetOpen"
      >
        <PhDotsThreeVertical :size="22" aria-hidden="true" />
        <span>Menu</span>
      </button>
    </nav>
  </main>
</template>

<style scoped>
@media (max-width: 768px) {
  /* The phone pane column must end exactly where the fixed tab bar
     begins: the view takes the dynamic viewport height, reserves the
     tab bar's exact height (56px buttons + 1px border + safe area) as
     bottom padding, and the pane area flexes into the space between
     the pane switcher and that line. The height is fixed, not a
     minimum: with only a minimum, a taller pane stack (sub-panes, a
     second strip row) would grow the page and push the strip below
     the tab bar instead of shrinking the chart. The grid needs its
     own min-height for the same reason (flex items do not shrink
     below their content by default). The top and inline padding go
     to zero because the chart runs edge to edge on the phone: that
     page inset only existed to show off the pane's card frame. */
  .chart-view-main {
    height: 100dvh;
    min-height: 100dvh;
    padding-top: 0;
    padding-right: 0;
    padding-bottom: var(--phone-tab-bar-reserve);
    padding-left: 0;
  }

  .pane-area {
    flex: 1 1 auto;
    min-height: 0;
    align-items: stretch;
  }

  .pane-grid {
    grid-template-rows: minmax(0, 1fr);
    min-height: 0;
  }

  /* The replay bar is one row of controls: it takes its height out
     of the same fixed viewport and the pane area flexes around it. */
  .replay-bar {
    flex: none;
  }
}

.tab-button {
  display: flex;
  min-height: 56px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  font-size: 10px;
  color: var(--color-muted);
}

.tab-button[data-active="true"] {
  color: var(--color-accent);
  font-weight: 600;
  box-shadow: inset 0 2px 0 var(--color-accent);
}

.sheet-group-label {
  padding: 0.5rem 0.5rem 0.25rem;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.sheet-row {
  display: flex;
  width: 100%;
  min-height: 44px;
  align-items: center;
  gap: 0.5rem;
  border-radius: 0.375rem;
  padding: 0 0.5rem;
  text-align: left;
  font-size: 14px;
  color: var(--color-text);
}

.sheet-row:disabled {
  opacity: 0.45;
}

@media (min-width: 1101px) {
  .app-toolbar :deep(.app-button) {
    height: 32px;
    min-height: 32px;
    padding-top: 0;
    padding-bottom: 0;
  }
}

@media (max-width: 768px) {
  .app-toolbar :deep(.layout-toolbar) {
    flex-basis: 100%;
    order: 3;
  }
}

@media (max-width: 430px) {
  :deep(.compact-watchlist-button > span) {
    display: none;
  }
}
</style>
