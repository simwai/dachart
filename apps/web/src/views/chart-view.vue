<script setup lang="ts">
import {
  PhArrowsLeftRight,
  PhBell,
  PhBookOpen,
  PhBooks,
  PhChartLine,
  PhChartLineUp,
  PhChatText,
  PhCheck,
  PhCode,
  PhDotsThreeVertical,
  PhFilePlus,
  PhFolderOpen,
  PhGlobe,
  PhListBullets,
  PhMoon,
  PhPlugsConnected,
  PhPlus,
  PhSignIn,
  PhSignOut,
  PhSlidersHorizontal,
  PhStack,
  PhSun,
  PhTrash,
  PhTray,
  PhUserPlus,
  PhX,
} from '@phosphor-icons/vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { FUNDING_SOURCES, timeframeMs } from '@dachart/shared/candle-helpers.js'
import { type SymbolRef } from '@dachart/shared/candle-schemas.js'
import { PINE_PROTOCOL_VERSION, toPineTimeframe } from '@dachart/shared/pine.js'
import { type PineCandle } from '@dachart/shared/pine-candle.interface.js'
import { type PineRunResult } from '@dachart/shared/pine-run-result.interface.js'
import { type PineTradeView } from '@dachart/shared/pine-trade-view.interface.js'
import {
  resolveTesterWindow,
  testerDataBounds,
  type TesterRangeSelection,
} from '@dachart/shared/tester-range.js'
import {
  toPropertyOverrideRecord,
  type TesterProperties,
} from '@dachart/shared/tester-properties.js'
import type { WfoConfig, WfoResultSummary } from '@dachart/shared/wfo.js'
import { type PineInputValue } from '@dachart/shared/pine-input-value.type.js'
import {
  gridColumns,
  LEGACY_STUDY_ID,
  MAX_PANES,
  studiesOfPane,
  type PaneState,
  type PaneStudyInstance,
} from '@dachart/shared/layout.js'
import { ANALYTICS_EVENT, trackAnalyticsEvent } from '../analytics'
import brandMarkUrl from '../assets/dachart-mark.svg'
import { shouldRestoreStudies } from '../layout-restore-decision'
import AppButton from '../components/app-button.vue'
import BottomPanel, {
  type TablesPanelEntry,
  type TesterPanelEntry,
} from '../components/bottom-panel.vue'
import { type BottomPanelEntry } from '../components/bottom-panel-entry.type'
import ChartPane from '../components/chart-pane.vue'
import FeedbackDialog from '../components/feedback-dialog.vue'
import LayoutBar from '../components/layout-bar.vue'
import PineEditor from '../components/pine-editor.vue'
import GuestSignupModal from '../components/guest-signup-modal.vue'
import SavePrompt from '../components/save-prompt.vue'
import TickerRow from '../components/ticker-row.vue'
import WatchlistPanel from '../components/watchlist-panel.vue'
import { useFullscreen } from '../composables/use-fullscreen'
import { useLayoutMode } from '../composables/use-layout-mode'
import { usePendingView } from '../composables/use-pending-view'
import { importGuestWorkspace } from '../guest/guest-migration'
import AlertsView from './alerts-view.vue'
import PaperView from './paper-view.vue'
import DocsView from './docs-view.vue'
import FeedbackInboxView from './feedback-inbox-view.vue'
import McpView from './mcp-view.vue'
import ResultsView from './results-view.vue'
import { applyScriptToPane } from '../pine/apply-study'
import { closedRunCandles } from '../pine/replay'
import { runPaneStudies, runSinglePaneStudy } from '../pine/run-pane-studies'
import { type WfoApplyRequest } from '../pine/wfo-apply-request.interface'
import { resolveTesterCandidateKey } from '../pine/tester-candidates'
import { collectTableTabs } from '../pine/table-grid'
import { testerCoverage, testerLoadTargetMs } from '../pine/tester-full-history'
import { type FullHistoryResult } from '../pine/full-history-result.interface.js'
import { type TesterCoverage } from '../pine/tester-coverage.interface.js'
import { useActiveStrategyStore } from '../stores/active-strategy-store'
import { useAuthStore } from '../stores/auth-store'
import { useDrawingStore } from '../stores/drawing-store'
import { useLayoutStore } from '../stores/layout-store'
import { useMarketStore } from '../stores/market-store'
import { usePineStore } from '../stores/pine-store'
import { useReplayStore } from '../stores/replay-store'
import { useGuestSignupModalStore } from '../stores/guest-signup-modal-store'
import { useSavePromptStore } from '../stores/save-prompt-store'
import { useSettingsStore } from '../stores/settings-store'
import { useWatchlistStore } from '../stores/watchlist-store'

const { t } = useI18n()

const auth = useAuthStore()
const activeStrategy = useActiveStrategyStore()
const layout = useLayoutStore()
const drawing = useDrawingStore()
const market = useMarketStore()
const watchlist = useWatchlistStore()
const pine = usePineStore()
const replay = useReplayStore()
const savePrompt = useSavePromptStore()
const guestSignupModal = useGuestSignupModalStore()
const settings = useSettingsStore()
const { mode: _layoutMode, isPhone: _isPhone, isDesktop: _isDesktop } = useLayoutMode()

const _activePane = ref(0)

// The fullscreen toggle takes the pane grid itself fullscreen
// (not a single pane, not the whole page), so the watchlist and
// panels stay out and the panes split the screen. The button sits
// in each pane's header beside its screenshot button; the view
// owns the state and the panes only report the press.
const _paneGridEl = ref<HTMLElement | undefined>(undefined)
const { isFullscreen: _isChartFullscreen, toggle: _toggleChartFullscreen } =
  useFullscreen(_paneGridEl)

// Study removal and settings stay with the pane component that owns
// the applied results and the settings sheet; the phone menu reaches
// them through these handles instead of duplicating the flows. The
// tester trade jump uses the same handle: the pane owns its charts
// and its series, so it pages and frames the trade itself.
interface PaneStudyActions {
  removeStudy: (instanceId: string) => void
  openStudySettings: (instanceId: string) => void
  jumpToTrade: (entryTimeMs: number, exitTimeMs: number) => void
}

const _paneActions = new Map<number, PaneStudyActions>()

function bindPaneActions(index: number, el: unknown): void {
  if (
    el !== null &&
    typeof el === 'object' &&
    'removeStudy' in el &&
    'openStudySettings' in el &&
    'jumpToTrade' in el
  ) {
    _paneActions.set(index, el as PaneStudyActions)
  } else {
    _paneActions.delete(index)
  }
}

const _activeStudies = computed(() => {
  const pane = layout.panes[_activePane.value]
  return pane ? studiesOfPane(pane) : []
})

/**
 * The tester's full-history runs, one per strategy instance. A
 * tester measures over the history its own load fetched for the
 * selected range -- never over whatever the chart had preloaded --
 * so the same strategy and range give the same numbers at any
 * scroll depth. While a full run is still loading, the panel entry
 * falls back to the chart's run; the coverage line appears with the
 * full run and names the span it really measured.
 */
interface TesterFullRun {
  readonly signature: string
  readonly result: PineRunResult
  readonly candles: readonly PineCandle[]
  readonly history: FullHistoryResult
}

const _testerFullRuns = ref<ReadonlyMap<string, TesterFullRun>>(new Map())
const _testerRunGenerations = new Map<string, number>()

/**
 * The generation of the full-history load currently in flight per
 * tester entry, if any. The panel entry reads it as its loading
 * state: while a load (or the re-run it feeds) runs, the tester
 * still shows the previous run, and the header must say a new one
 * is coming instead of sitting silent. The generation rides along
 * so a superseded load settling late cannot clear the flag of the
 * load that replaced it.
 */
const _testerLoadingGens = ref<ReadonlyMap<string, number>>(new Map())

function markTesterLoading(key: string, generation: number): void {
  const next = new Map(_testerLoadingGens.value)
  next.set(key, generation)
  _testerLoadingGens.value = next
}

function clearTesterLoading(key: string, generation: number): void {
  if (_testerLoadingGens.value.get(key) !== generation) {
    return
  }
  const next = new Map(_testerLoadingGens.value)
  next.delete(key)
  _testerLoadingGens.value = next
}

/** What makes two runs of one instance different runs: the market,
 * the script and its settings. The chart's candle count is NOT part
 * of it -- that independence is the point of the tester load. */
function testerStudySignature(pane: PaneState, study: PaneStudyInstance): string {
  return [
    pane.source,
    pane.symbolId,
    pane.timeframe,
    study.source,
    JSON.stringify(study.inputs ?? {}),
    JSON.stringify(study.testerProperties ?? null),
  ].join('|')
}

function testerHistoryCovers(
  history: FullHistoryResult,
  targetStartMs: number | undefined,
): boolean {
  return (
    history.exhausted ||
    history.hitCap ||
    targetStartMs === undefined ||
    (history.candles[0] !== undefined && history.candles[0].timeMs <= targetStartMs)
  )
}

function testerCoverageOf(
  full: TesterFullRun,
  study: PaneStudyInstance,
): TesterCoverage | undefined {
  const resolution = resolveTesterWindow(study.testerRange, testerDataBounds(full.candles))
  if (resolution.status !== 'ok') {
    return undefined
  }
  return testerCoverage(full.history.candles, resolution.window)
}

// The bottom panel answers to the panes on screen: on a phone that
// is the active pane alone, on wider layouts every visible pane. The
// runs themselves stay in the pine store, where the panes put them;
// the panel only reads them back out per pane and study -- one tester
// entry per strategy, and one tables entry per script whose run
// produced tables.
const _panelEntries = computed<readonly BottomPanelEntry[]>(() => {
  const testers: TesterPanelEntry[] = []
  const applied: Array<{ key: string; name: string; result: PineRunResult }> = []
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
      if (entry.result.meta?.kind === 'strategy') {
        const full = _testerFullRuns.value.get(key)
        const fullMatches =
          full !== undefined && full.signature === testerStudySignature(pane, study)
        testers.push({
          kind: 'tester',
          key,
          name: entry.result.meta.title,
          // The entry stays listed when the eye hides the strategy:
          // the panel needs to know the strategy exists so its
          // tester can fall back — and, with every strategy hidden,
          // show its empty state instead of vanishing.
          hidden: study.hidden === true,
          result: fullMatches ? full.result : entry.result,
          candles: fullMatches ? full.candles : entry.candles,
          timeframe: pane.timeframe,
          symbolId: FUNDING_SOURCES.includes(pane.source) ? pane.symbolId : undefined,
          source: FUNDING_SOURCES.includes(pane.source) ? pane.source : undefined,
          marketSource: pane.source,
          testerRange: study.testerRange,
          testerProperties: study.testerProperties,
          coverage: fullMatches ? testerCoverageOf(full, study) : undefined,
          loading: _testerLoadingGens.value.has(key),
          scriptSource: study.source,
          symbol: pane.symbolId,
          wfoConfig: study.wfoConfig,
          wfoResultSummary: study.wfoResultSummary,
          instanceInputs: study.inputs,
        })
      }
    }
  }
  const tables: TablesPanelEntry[] = collectTableTabs(applied).map((tab) => ({
    kind: 'tables',
    // A strategy with tables earns both entries; the prefix keeps
    // its two tab keys apart.
    key: `tables:${tab.key}`,
    name: tab.name,
    tables: tab.tables,
  }))
  const entries: BottomPanelEntry[] = [...testers, ...tables]
  return entries
})

// The layout's one active strategy, resolved from the same entries
// and the same stored pick the bottom panel's tester resolves from,
// so the tester and the chart panes can never name different
// strategies active. The panes receive the key and answer their
// label rendering to it (see active-strategy.ts).
const _activeStrategyKey = computed(() => {
  const testers = _panelEntries.value.filter(
    (entry): entry is TesterPanelEntry => entry.kind === 'tester',
  )
  return resolveTesterCandidateKey(testers, activeStrategy.pickFor(layout.activeId))
})

interface TesterTarget {
  readonly key: string
  readonly pane: PaneState
  readonly study: PaneStudyInstance
  readonly latestMs: number
}

/** The strategy instances the panel shows, with the pane and study
 * the full-history load needs -- the same visible-pane rule the
 * panel entries follow. An eye-hidden strategy is no tester
 * candidate, so its full-history load waits until the eye shows
 * it again. */
const _testerTargets = computed<readonly TesterTarget[]>(() => {
  const targets: TesterTarget[] = []
  const paneIndexes = _isPhone.value ? [_activePane.value] : layout.panes.map((_, index) => index)
  for (const index of paneIndexes) {
    const pane = layout.panes[index]
    if (!pane) {
      continue
    }
    for (const study of studiesOfPane(pane)) {
      const entry = pine.appliedInstance(index, studyInstanceId(study))
      if (!entry || entry.result.meta?.kind !== 'strategy' || study.hidden === true) {
        continue
      }
      const latest = entry.candles[entry.candles.length - 1]
      if (latest === undefined) {
        continue
      }
      targets.push({
        key: `${index}:${studyInstanceId(study)}`,
        pane,
        study,
        latestMs: latest.time,
      })
    }
  }
  return targets
})

async function ensureTesterFullRun(target: TesterTarget): Promise<void> {
  const { key, pane, study } = target
  const signature = testerStudySignature(pane, study)
  const targetStartMs = testerLoadTargetMs(study.testerRange, target.latestMs)
  const cached = _testerFullRuns.value.get(key)
  if (
    cached !== undefined &&
    cached.signature === signature &&
    testerHistoryCovers(cached.history, targetStartMs)
  ) {
    return
  }
  const generation = (_testerRunGenerations.get(key) ?? 0) + 1
  _testerRunGenerations.set(key, generation)
  markTesterLoading(key, generation)
  try {
    const history = await market.loadFullSeries(auth.accessToken, pane, targetStartMs)
    if (_testerRunGenerations.get(key) !== generation || history === undefined) {
      return
    }
    const pineTimeframe = toPineTimeframe(pane.timeframe)
    const barMs = timeframeMs(pane.timeframe)
    if (pineTimeframe === undefined || barMs === undefined) {
      return
    }
    const candles = closedRunCandles(history.candles, barMs, Date.now(), undefined)
    if (candles.length === 0) {
      return
    }
    const outcome = await pine.runDetached({
      protocolVersion: PINE_PROTOCOL_VERSION,
      source: study.source,
      symbol: pane.symbolId,
      timeframe: pineTimeframe,
      candles,
      inputs: { ...(study.inputs ?? {}) },
      ...(study.testerProperties !== undefined
        ? { properties: toPropertyOverrideRecord(study.testerProperties) }
        : {}),
    })
    if (_testerRunGenerations.get(key) !== generation || !outcome.ok) {
      return
    }
    const next = new Map(_testerFullRuns.value)
    next.set(key, { signature, result: outcome.value, candles, history })
    _testerFullRuns.value = next
    // The tester run has finished and its result is stored: count it
    // with the trade count bucketed, so the event shows backtests are
    // producing trades without recording anything about the strategy.
    trackAnalyticsEvent(ANALYTICS_EVENT.backtestCompleted, {
      trades: backtestTradesBucket(outcome.value.trades.length),
    })
    // The same completion is the guest modal's trigger: a finished run
    // with a stored result is a real backtest, so the count lives here
    // and nowhere else (not on the analytics call, which can be blocked
    // without the run being any less finished).
    guestSignupModal.noteBacktestCompleted(auth.isAuthenticated)
  } finally {
    clearTesterLoading(key, generation)
  }
}

function backtestTradesBucket(trades: number): string {
  if (trades === 0) {
    return '0'
  }
  if (trades <= 10) {
    return '1-10'
  }
  if (trades <= 50) {
    return '11-50'
  }
  return '50+'
}

// A target's identity for the watcher: its key, its study signature
// and its range pick. The range is in the key because a deeper pick
// can demand a deeper load; the chart's own candle count is
// deliberately NOT in it.
watch(
  () =>
    _testerTargets.value
      .map(
        (target) =>
          `${target.key}#${testerStudySignature(target.pane, target.study)}#${JSON.stringify(target.study.testerRange ?? null)}`,
      )
      .join(';'),
  () => {
    for (const target of _testerTargets.value) {
      void ensureTesterFullRun(target)
    }
  },
  { immediate: true },
)

function studyInstanceId(study: PaneStudyInstance): string {
  return study.id ?? LEGACY_STUDY_ID
}

/**
 * A tester range pick belongs to the strategy instance it measures:
 * it is written into that instance's layout entry, so the layout
 * save carries it and a layout switch restores it. Keys that do not
 * name a pane instance own no entry and are ignored.
 */
function onTesterRangeChange(key: string, range: TesterRangeSelection): void {
  const separator = key.indexOf(':')
  if (separator < 0) {
    return
  }
  const paneIndex = Number(key.slice(0, separator))
  const instanceId = key.slice(separator + 1)
  const pane = layout.panes[paneIndex]
  if (!pane || !Number.isInteger(paneIndex)) {
    return
  }
  layout.updatePane(paneIndex, {
    studies: studiesOfPane(pane).map((study) =>
      studyInstanceId(study) === instanceId
        ? { ...study, id: instanceId, testerRange: range }
        : { ...study },
    ),
  })
}

/**
 * A walk-forward config or result summary belongs to the strategy
 * instance it was measured on, written back like the tester range:
 * the layout carries the config and the headline, the fold record
 * itself stays in the computing device's IndexedDB. Standalone keys
 * name no pane instance and are ignored, as with the range.
 */
function updateTesterInstance(
  key: string,
  patch: (study: PaneStudyInstance) => PaneStudyInstance,
): void {
  const separator = key.indexOf(':')
  if (separator < 0) {
    return
  }
  const paneIndex = Number(key.slice(0, separator))
  const instanceId = key.slice(separator + 1)
  const pane = layout.panes[paneIndex]
  if (!pane || !Number.isInteger(paneIndex)) {
    return
  }
  layout.updatePane(paneIndex, {
    studies: studiesOfPane(pane).map((study) =>
      studyInstanceId(study) === instanceId ? patch({ ...study, id: instanceId }) : { ...study },
    ),
  })
}

function onTesterWfoConfigChange(key: string, config: WfoConfig): void {
  updateTesterInstance(key, (study) => ({ ...study, wfoConfig: config }))
}

function onTesterWfoResultSummaryChange(key: string, summary: WfoResultSummary): void {
  updateTesterInstance(key, (study) => ({ ...study, wfoResultSummary: summary }))
}

function parseTesterKey(key: string): { paneIndex: number; instanceId: string } | undefined {
  const separator = key.indexOf(':')
  if (separator < 0) {
    return undefined
  }
  const paneIndex = Number(key.slice(0, separator))
  if (!Number.isInteger(paneIndex) || layout.panes[paneIndex] === undefined) {
    return undefined
  }
  return { paneIndex, instanceId: key.slice(separator + 1) }
}

/**
 * An optimisation applied a configuration — a new best during
 * a single-window search, a fold's winner during a walk-forward
 * run: it becomes the instance's actual settings — written
 * into the layout entry like any manual settings change (so it
 * persists and survives reload the same way) and re-run, which
 * also re-measures the tester entry from the applied values.
 */
function onTesterWfoApplyInputs(key: string, request: WfoApplyRequest): void {
  const parsed = parseTesterKey(key)
  if (parsed === undefined) {
    return
  }
  updateTesterInstance(key, (study) => ({ ...study, inputs: { ...request.inputs } }))
  const updated = layout.panes[parsed.paneIndex]
  if (updated) {
    void runPaneStudies(parsed.paneIndex, updated, auth.accessToken)
  }
}

/**
 * The live preview of a running single-window search: each trial
 * the panel reports is run on the affected instance only, on a
 * transient pane copy — the layout is never written, so nothing
 * about a preview persists. Trials arrive faster than a run
 * completes, so the drain keeps only the newest pending trial
 * per instance: the chart always converges to the trial being
 * evaluated now, never to a queue of stale ones.
 */
const _previewLatest = new Map<string, Readonly<Record<string, PineInputValue>>>()
const _previewDraining = new Set<string>()

function onTesterWfoPreviewInputs(
  key: string,
  inputs: Readonly<Record<string, PineInputValue>>,
): void {
  _previewLatest.set(key, inputs)
  if (_previewDraining.has(key)) {
    return
  }
  _previewDraining.add(key)
  void drainOptimizerPreview(key)
}

async function drainOptimizerPreview(key: string): Promise<void> {
  try {
    for (;;) {
      const inputs = _previewLatest.get(key)
      if (inputs === undefined) {
        return
      }
      _previewLatest.delete(key)
      const parsed = parseTesterKey(key)
      if (parsed === undefined) {
        continue
      }
      const pane = layout.panes[parsed.paneIndex]
      if (pane === undefined) {
        continue
      }
      const transient: PaneState = {
        ...pane,
        studies: studiesOfPane(pane).map((study) =>
          studyInstanceId(study) === parsed.instanceId
            ? { ...study, id: parsed.instanceId, inputs: { ...inputs } }
            : { ...study },
        ),
      }
      await runSinglePaneStudy(parsed.paneIndex, transient, parsed.instanceId, auth.accessToken)
    }
  } finally {
    _previewDraining.delete(key)
  }
}

/**
 * A properties change is not a re-read of the finished run like the
 * range: it changes what the strategy runs with, so the instance is
 * written back and re-run, and the tester re-renders from the new
 * result. An empty override set clears the stored field, so "reset
 * to script values" returns the entry to its pre-properties shape.
 */
function onTesterPropertiesChange(key: string, properties: TesterProperties): void {
  const separator = key.indexOf(':')
  if (separator < 0) {
    return
  }
  const paneIndex = Number(key.slice(0, separator))
  const instanceId = key.slice(separator + 1)
  const pane = layout.panes[paneIndex]
  if (!pane || !Number.isInteger(paneIndex)) {
    return
  }
  const hasOverrides = Object.keys(properties).length > 0
  layout.updatePane(paneIndex, {
    studies: studiesOfPane(pane).map((study) =>
      studyInstanceId(study) === instanceId
        ? {
            ...study,
            id: instanceId,
            testerProperties: hasOverrides ? { ...properties } : undefined,
          }
        : { ...study },
    ),
  })
  const updated = layout.panes[paneIndex]
  if (updated) {
    void runPaneStudies(paneIndex, updated, auth.accessToken)
  }
}

/**
 * A click on a tester trade row jumps that pane's chart to the
 * trade. The jump belongs to the pane the tester entry names: its
 * symbol and timeframe must still be the run's, checked against
 * the entry itself — entries are rebuilt from the live panes on
 * every change, so a mismatch can only be a click racing a symbol
 * or timeframe switch, and that click simply does nothing. The
 * chart is never switched to another symbol behind the user's
 * back. On the phone the jump also brings the pane forward (the
 * entries there already belong to the active pane; on desktop it
 * focuses the pane the tester measures).
 */
function onTesterTradeSelect(key: string, trade: PineTradeView): void {
  const separator = key.indexOf(':')
  if (separator < 0) {
    return
  }
  const paneIndex = Number(key.slice(0, separator))
  const pane = layout.panes[paneIndex]
  if (!pane || !Number.isInteger(paneIndex)) {
    return
  }
  const entry = _panelEntries.value.find(
    (candidate): candidate is TesterPanelEntry =>
      candidate.kind === 'tester' && candidate.key === key,
  )
  if (
    entry === undefined ||
    entry.timeframe !== pane.timeframe ||
    (entry.symbolId !== undefined && entry.symbolId !== pane.symbolId)
  ) {
    return
  }
  _activePane.value = paneIndex
  _paneActions.get(paneIndex)?.jumpToTrade(trade.entryTimeMs, trade.exitTimeMs)
}
const _watchlistOpen = ref(false)
const _layoutSwitcherOpen = ref(false)
const _pineOpen = ref(false)
const _resultsOpen = ref(false)
const _mcpOpen = ref(false)
// The landing page's documentation link lands on /app/#docs: the hash
// opens the guide directly instead of leaving the visitor in the chart.
const _docsOpen = ref(typeof window !== 'undefined' && window.location.hash === '#docs')
const _alertsOpen = ref(false)
const _paperOpen = ref(false)
const _feedbackOpen = ref(false)
const _feedbackInboxOpen = ref(false)
const _actionsOpen = ref(false)
const _sheetOpen = ref(false)
const _loadListOpen = ref(false)
const _sheetNameDraft = ref(layout.name)

const _isCompact = computed(() => _layoutMode.value !== 'desktop')
const _overlayOpen = computed(
  () =>
    _resultsOpen.value ||
    _mcpOpen.value ||
    _docsOpen.value ||
    _alertsOpen.value ||
    _paperOpen.value ||
    _feedbackInboxOpen.value ||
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
    case 'saving':
      return t('layout.saving')
    case 'saved':
      return t('layout.saved')
    case 'error':
      return t('layout.saveFailed')
    default:
      return ''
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
async function restorePaneStudy(
  token: string | undefined,
  index: number,
  pane: PaneState,
): Promise<void> {
  await runPaneStudies(index, pane, token)
}

let _restoreGeneration = 0

async function restoreStudies(token: string | undefined): Promise<void> {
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
  // The boot runs the same for guests and accounts; the stores take
  // the possibly-undefined token and bind to the local guest
  // workspace when there is none.
  const token = auth.accessToken
  if (token !== undefined) {
    // A guest who just signed in brings local work: it moves into
    // the account before the account state loads, so the loads below
    // already see the imported layouts and scripts. A failed import
    // keeps the local copy and resumes on a later sign-in.
    await importGuestWorkspace(token)
  }
  await Promise.all([layout.load(token), watchlist.load(token), pine.load(token)])
  if (layout.activeId !== undefined) {
    await drawing.attachLayout(token, layout.activeId)
  }
  pine.setTargetPane(_activePane.value)
  market.connectStream(token)
  market.syncStreams(layout.panes)
  await restoreStudies(token)
  await consumePendingScript()
})

interface PendingScriptHandOff {
  readonly mode: 'apply' | 'editor'
  readonly name: string | undefined
  readonly source: string
  readonly scriptId: string | undefined
}

// A library page hands a script over in local storage, with the mode
// stated: 'apply' (Add to chart) puts it on the active pane with the
// editor staying closed, 'editor' is the reader's deliberate fork
// into the Pine editor. The hand-off is consumed once — a later
// plain visit must not resurrect it — and only after the boot has
// restored the layout, so an apply lands on real panes.
function readPendingScript(): PendingScriptHandOff | undefined {
  try {
    const pending = window.localStorage.getItem('dachart.pendingScript')
    if (pending === null) {
      return undefined
    }
    window.localStorage.removeItem('dachart.pendingScript')
    const parsed = JSON.parse(pending) as {
      mode?: unknown
      name?: unknown
      source?: unknown
      scriptId?: unknown
    }
    if (typeof parsed.source !== 'string' || parsed.source === '') {
      return undefined
    }
    return {
      // Hand-offs written before modes existed opened the editor;
      // anything but an explicit 'apply' keeps that reading.
      mode: parsed.mode === 'apply' ? 'apply' : 'editor',
      name: typeof parsed.name === 'string' && parsed.name !== '' ? parsed.name : undefined,
      source: parsed.source,
      scriptId:
        typeof parsed.scriptId === 'string' && parsed.scriptId !== '' ? parsed.scriptId : undefined,
    }
  } catch {
    // A malformed or unavailable hand-off never blocks the chart.
    return undefined
  }
}

async function consumePendingScript(): Promise<void> {
  const handOff = readPendingScript()
  if (handOff === undefined) {
    return
  }
  if (handOff.mode === 'apply') {
    const outcome = await applyScriptToPane(_activePane.value, {
      name: handOff.name ?? t('pine.editor.untitledScript'),
      source: handOff.source,
    })
    if (outcome.kind === 'applied') {
      return
    }
    // An apply that cannot land (the pane cap, a series that failed
    // to load) must not swallow the reader's intent: fall back to
    // the editor draft, where the script is at least on screen.
  }
  if (handOff.scriptId !== undefined) {
    pine.selectScript(handOff.scriptId)
  } else {
    pine.newDraft(handOff.source, handOff.name)
  }
  _pineOpen.value = true
}

// Drawings and applied studies follow the active layout: a layout
// switch attaches the drawing store to the new layout id and
// restores that layout's studies. The first save of a fresh layout
// also attaches the drawings to the id the layout just gained, but
// it is not a switch — the panes are the same array, so the studies
// on screen already are this layout's and a restore would only
// clear and re-run them (the bottom panel visibly remounted). A
// replay never crosses into the new layout: its cutoff belongs to
// the bars of the one it started on.
watch([() => layout.activeId, () => layout.panes], ([id, panes], [previousId, previousPanes]) => {
  const token = auth.accessToken
  if (id !== previousId) {
    replay.exit()
  }
  if (id !== undefined && id !== drawing.layoutId) {
    void drawing.attachLayout(token, id)
  }
  if (shouldRestoreStudies(id, previousId, panes, previousPanes)) {
    void restoreStudies(token)
  }
})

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
    document.body.style.overflow = open ? 'hidden' : ''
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
    if (replay.mode !== 'off' && replay.paneIndex >= length) {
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
  if (replay.mode === 'off') {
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
  if (event.key === 'Escape') {
    // While a drawing tool is armed its own Escape handling owns the
    // key (cancel the draft, leave the tool); replay yields.
    if (drawing.tool !== 'cursor') {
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
  if (event.key === ' ') {
    // A focused button already toggles itself on Space; handling it
    // here too would toggle play twice and land back where it was.
    if (target?.closest('button')) {
      return
    }
    event.preventDefault()
    replay.togglePlay()
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    replay.stepForward()
  } else if (event.key === 'ArrowLeft') {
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
  if (key === 'z' && event.shiftKey) {
    if (drawing.canRedo) {
      event.preventDefault()
      drawing.redo()
    }
  } else if (key === 'z') {
    if (drawing.canUndo) {
      event.preventDefault()
      drawing.undo()
    }
  } else if (key === 'y') {
    if (drawing.canRedo) {
      event.preventDefault()
      drawing.redo()
    }
  }
}

onMounted(() => {
  window.addEventListener('keydown', onReplayKeydown)
  window.addEventListener('keydown', onDrawingHistoryKeydown)
  // The library hand-off is consumed by the boot above
  // (consumePendingScript), once the layout it applies to exists.
})

onUnmounted(() => {
  window.removeEventListener('keydown', onReplayKeydown)
  window.removeEventListener('keydown', onDrawingHistoryKeydown)
  if (_replayRerunTimer) {
    clearTimeout(_replayRerunTimer)
  }
  document.body.style.overflow = ''
  market.disconnectStream()
})

function selectPane(index: number): void {
  _activePane.value = index
}

function onLayoutSwitcherSelect(index: number): void {
  selectPane(index)
  _layoutSwitcherOpen.value = false
}

// The theme toggle names its target, not its state: the sun in the
// dark theme offers the light one, the moon in the light theme the
// way back. One handler serves the toolbar button, the compact menu
// row and the phone sheet row.
function toggleAppTheme(): void {
  settings.setAppTheme(settings.appTheme === 'dark' ? 'light' : 'dark')
}

function openResults(): void {
  _actionsOpen.value = false
  _sheetOpen.value = false
  _mcpOpen.value = false
  _docsOpen.value = false
  _alertsOpen.value = false
  _paperOpen.value = false
  _feedbackInboxOpen.value = false
  _resultsOpen.value = true
}

function openLibrary(): void {
  const prefix = window.location.pathname.startsWith('/app/') ? '/app' : ''
  window.location.href = `${prefix}/library`
}

function openDocs(): void {
  _actionsOpen.value = false
  _sheetOpen.value = false
  _resultsOpen.value = false
  _mcpOpen.value = false
  _alertsOpen.value = false
  _paperOpen.value = false
  _feedbackInboxOpen.value = false
  _docsOpen.value = true
}

function openMcp(): void {
  _actionsOpen.value = false
  _sheetOpen.value = false
  _resultsOpen.value = false
  _docsOpen.value = false
  _alertsOpen.value = false
  _paperOpen.value = false
  _feedbackInboxOpen.value = false
  _mcpOpen.value = true
}

function openAlerts(): void {
  _actionsOpen.value = false
  _sheetOpen.value = false
  _resultsOpen.value = false
  _mcpOpen.value = false
  _docsOpen.value = false
  _paperOpen.value = false
  _feedbackInboxOpen.value = false
  _alertsOpen.value = true
}

function openPaper(): void {
  _actionsOpen.value = false
  _sheetOpen.value = false
  _resultsOpen.value = false
  _mcpOpen.value = false
  _docsOpen.value = false
  _alertsOpen.value = false
  _feedbackInboxOpen.value = false
  _paperOpen.value = true
}

function openFeedback(): void {
  _actionsOpen.value = false
  _sheetOpen.value = false
  _feedbackOpen.value = true
}

function openFeedbackInbox(): void {
  _actionsOpen.value = false
  _sheetOpen.value = false
  _resultsOpen.value = false
  _mcpOpen.value = false
  _docsOpen.value = false
  _alertsOpen.value = false
  _feedbackInboxOpen.value = true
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
  _resultsOpen.value = false
  _mcpOpen.value = false
  _alertsOpen.value = false
  _pineOpen.value = true
}

function onTabChart(): void {
  _watchlistOpen.value = false
  _pineOpen.value = false
  _sheetOpen.value = false
  _resultsOpen.value = false
  _mcpOpen.value = false
  _alertsOpen.value = false
}

function onTabWatchlist(): void {
  _pineOpen.value = false
  _sheetOpen.value = false
  _resultsOpen.value = false
  _mcpOpen.value = false
  _alertsOpen.value = false
  _watchlistOpen.value = !_watchlistOpen.value
}

function onTabPine(): void {
  _watchlistOpen.value = false
  _sheetOpen.value = false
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

// The layout autosave is a save like any other: the first time a
// guest's layout actually persists (to this browser's workspace),
// the sign-up prompt belongs to that moment, the same as an
// explicit script save in the editor. Only the completed save
// counts — entering 'saved' — so a guest who merely looks at the
// chart is never prompted.
watch(
  () => layout.saveState,
  (state) => {
    if (state === 'saved' && !auth.isAuthenticated) {
      savePrompt.noteGuestSave()
    }
  },
)

// Signed in (here or anywhere else): the prompts' reason is gone.
watch(
  () => auth.isAuthenticated,
  (authenticated) => {
    if (authenticated) {
      savePrompt.close()
      guestSignupModal.close()
    }
  },
)

function onSavePromptSignup(): void {
  savePrompt.close()
  openAuth('register')
}

function onGuestSignupModalSignup(): void {
  guestSignupModal.signup()
  openAuth('register')
}

// The guest's way into an account: the auth screen mounts over the
// app entry, and dismissing it lands right back in this workspace.
function openAuth(mode: 'sign-in' | 'register'): void {
  _actionsOpen.value = false
  _sheetOpen.value = false
  _alertsOpen.value = false
  _mcpOpen.value = false
  auth.requestAuthScreen(mode)
}
</script>

<template>
  <!-- The desktop frame runs edge to edge like TradingView: no
       centred column and no horizontal page inset. The phone keeps
       its own zero-inset rule in the <=768px block below. -->
  <main
    class="chart-view-main flex min-h-screen w-full min-w-0 flex-col gap-1 overflow-x-clip py-2 pt-1"
  >
    <header
      class="app-toolbar flex min-w-0 flex-wrap items-center gap-1 px-1 min-[1101px]:h-9 min-[1101px]:flex-nowrap max-[768px]:hidden"
    >
      <img :src="brandMarkUrl" alt="" class="h-5 w-auto shrink-0" data-testid="app-brand-mark" />
      <h1 class="shrink-0 text-body font-semibold tracking-display">DaChart</h1>
      <span class="max-w-44 min-w-0 truncate text-label text-muted max-[1400px]:hidden">
        {{ auth.user?.email }}
      </span>
      <LayoutBar />
      <div
        class="relative flex shrink-0 items-center gap-1.5 min-[1101px]:hidden max-[768px]:hidden"
      >
        <AppButton
          class="compact-watchlist-button"
          :icon="PhListBullets"
          :label="t('watchlist.title')"
          testid="watchlist-open"
          @click="_watchlistOpen = true"
        />
        <AppButton
          :icon="PhCode"
          :tooltip="t('chart.header.openPineEditor')"
          testid="pine-open"
          @click="_pineOpen = true"
        />
        <AppButton
          :icon="PhDotsThreeVertical"
          :tooltip="t('chart.header.moreActions')"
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
            :label="t('chart.header.results')"
            testid="results-button-compact"
            @click="openResults"
          />
          <AppButton
            :icon="PhBell"
            :label="t('chart.header.priceAlerts')"
            testid="alerts-button-compact"
            @click="openAlerts"
          />
          <AppButton
            :icon="PhPlugsConnected"
            :label="t('chart.header.mcpAccess')"
            testid="mcp-button-compact"
            @click="openMcp"
          />
          <AppButton
            :icon="PhBookOpen"
            :label="t('chart.header.documentation')"
            testid="docs-button-compact"
            @click="openDocs"
          />
          <AppButton
            :icon="PhBooks"
            :label="t('community.title')"
            testid="library-button-compact"
            @click="openLibrary"
          />
          <!-- No settings detour: the language is picked right in
               this menu, and the editor theme lives in the Pine
               editor's own picker. -->
          <label class="flex min-h-11 items-center gap-2 rounded-md px-2 text-body text-fg">
            <PhGlobe :size="18" aria-hidden="true" class="shrink-0 text-muted" />
            <span class="min-w-0 flex-1">{{ t('common.language') }}</span>
            <select
              class="rounded-md border border-border bg-surface-muted px-1.5 py-1 text-body text-fg"
              :value="settings.language"
              data-testid="menu-language"
              :aria-label="t('common.language')"
              @change="settings.setLanguage(($event.target as HTMLSelectElement).value)"
            >
              <option value="en">English</option>
              <option value="de">Deutsch</option>
              <option value="es">Español</option>
              <option value="hi">हिन्दी</option>
            </select>
          </label>
          <AppButton
            :icon="settings.appTheme === 'dark' ? PhSun : PhMoon"
            :label="
              settings.appTheme === 'dark'
                ? t('chart.header.themeLight')
                : t('chart.header.themeDark')
            "
            testid="theme-toggle-compact"
            @click="toggleAppTheme"
          />
          <AppButton
            :icon="PhChatText"
            :label="t('chart.header.feedback')"
            testid="feedback-button-compact"
            @click="openFeedback"
          />
          <AppButton
            v-if="auth.user?.isAdmin"
            :icon="PhTray"
            :label="t('chart.header.feedbackInbox')"
            testid="feedback-inbox-button-compact"
            @click="openFeedbackInbox"
          />
          <AppButton
            v-if="!auth.isAuthenticated"
            :icon="PhUserPlus"
            :label="t('account.signUpToSave')"
            testid="guest-signup-compact"
            @click="openAuth('register')"
          />
          <AppButton
            v-if="!auth.isAuthenticated"
            :icon="PhSignIn"
            :label="t('account.logIn')"
            testid="guest-login-compact"
            @click="openAuth('sign-in')"
          />
          <AppButton
            v-if="auth.isAuthenticated"
            :icon="PhSignOut"
            :label="t('account.signOut')"
            testid="sign-out-compact"
            @click="signOut"
          />
        </div>
      </div>
      <AppButton
        class="shrink-0 max-[1100px]:hidden"
        :icon="PhChartLineUp"
        :tooltip="t('chart.header.results')"
        testid="results-button"
        @click="openResults"
      />
      <AppButton
        class="shrink-0 max-[1100px]:hidden"
        :icon="PhBooks"
        :tooltip="t('community.open')"
        testid="library-button"
        @click="openLibrary"
      />
      <AppButton
        class="shrink-0 max-[1100px]:hidden"
        :icon="PhBell"
        :tooltip="t('chart.header.priceAlerts')"
        testid="alerts-button"
        @click="openAlerts"
      />
      <AppButton
        class="shrink-0 max-[1100px]:hidden"
        :icon="PhArrowsLeftRight"
        :tooltip="t('paper.title')"
        testid="paper-button"
        @click="openPaper"
      />
      <AppButton
        class="shrink-0 max-[1100px]:hidden"
        :icon="PhPlugsConnected"
        :tooltip="t('chart.header.mcpAccess')"
        testid="mcp-button"
        @click="openMcp"
      />
      <!-- The language select sits directly in the toolbar: there
           is no settings panel behind a gear any more, and the
           editor theme is picked in the Pine editor itself. -->
      <select
        class="h-8 shrink-0 rounded-md border border-border bg-surface-muted px-1.5 text-body text-fg max-[1100px]:hidden"
        :value="settings.language"
        data-testid="settings-language"
        :aria-label="t('common.language')"
        @change="settings.setLanguage(($event.target as HTMLSelectElement).value)"
      >
        <option value="en">English</option>
        <option value="de">Deutsch</option>
        <option value="es">Español</option>
        <option value="hi">हिन्दी</option>
      </select>
      <AppButton
        class="shrink-0 max-[1100px]:hidden"
        :icon="settings.appTheme === 'dark' ? PhSun : PhMoon"
        :tooltip="
          settings.appTheme === 'dark' ? t('chart.header.themeLight') : t('chart.header.themeDark')
        "
        testid="theme-toggle"
        @click="toggleAppTheme"
      />
      <AppButton
        class="shrink-0 max-[1100px]:hidden"
        :icon="PhChatText"
        :tooltip="t('chart.header.sendFeedback')"
        testid="feedback-button"
        @click="openFeedback"
      />
      <AppButton
        v-if="auth.user?.isAdmin"
        class="shrink-0 max-[1100px]:hidden"
        :icon="PhTray"
        :tooltip="t('chart.header.feedbackInbox')"
        testid="feedback-inbox-button"
        @click="openFeedbackInbox"
      />
      <AppButton
        v-if="!auth.isAuthenticated"
        class="shrink-0 max-[1100px]:hidden"
        :icon="PhUserPlus"
        :label="t('account.signUpToSave')"
        variant="primary"
        testid="guest-signup"
        @click="openAuth('register')"
      />
      <AppButton
        v-if="!auth.isAuthenticated"
        class="shrink-0 max-[1100px]:hidden"
        :icon="PhSignIn"
        :tooltip="t('account.logIn')"
        testid="guest-login"
        @click="openAuth('sign-in')"
      />
      <AppButton
        v-if="auth.isAuthenticated"
        class="shrink-0 max-[1100px]:hidden"
        :icon="PhSignOut"
        :tooltip="t('account.signOut')"
        testid="sign-out"
        @click="signOut"
      />
    </header>
    <p v-if="_firstError" class="px-1 text-body text-danger" role="alert">
      {{ _firstError }}
    </p>
    <!-- The ticker row replaces the old phone-only pane tabs: it is
         always on screen (even with a single ticker, where the tabs
         never appeared at all) and carries the add/remove controls
         for the tickers themselves, not just switching. On the phone
         the row collapses into the pane header's layout switcher
         (Variant B), so the chart keeps the row's height. -->
    <TickerRow v-if="!_isPhone" :active-index="_activePane" @select="selectPane" />
    <div class="pane-area flex min-w-0 items-start gap-2">
      <div
        ref="_paneGridEl"
        class="pane-grid relative grid min-w-0 flex-1 gap-2"
        :style="_gridStyle"
        data-testid="pane-grid"
      >
        <ChartPane
          v-for="(pane, index) in layout.panes"
          v-show="!_isPhone || index === _activePane"
          :key="index"
          :ref="(el) => bindPaneActions(index, el)"
          :index="index"
          :pane="pane"
          :active-strategy-key="_activeStrategyKey"
          :removable="layout.panes.length > 1"
          :is-fullscreen="_isChartFullscreen"
          @activate="_activePane = index"
          @edit-study="onEditStudy(index)"
          @toggle-fullscreen="_toggleChartFullscreen"
          @open-scripts="_pineOpen = true"
        >
          <template v-if="_isPhone" #header-lead>
            <!-- Clicks inside the switcher must not bubble to the
                 pane's activate handler: choosing another pane would
                 be undone at once by the current pane re-activating
                 itself. -->
            <div class="relative" @click.stop>
              <AppButton
                :icon="PhStack"
                :tooltip="t('chart.pane.switchPane')"
                :active="_layoutSwitcherOpen"
                variant="ghost"
                testid="layout-switcher"
                @click="_layoutSwitcherOpen = !_layoutSwitcherOpen"
              />
              <template v-if="_layoutSwitcherOpen">
                <button
                  type="button"
                  class="fixed inset-0 z-40 h-full w-full cursor-default"
                  :aria-label="t('chart.pane.closeLayoutSwitcher')"
                  data-testid="layout-switcher-backdrop"
                  @click="_layoutSwitcherOpen = false"
                />
                <div
                  class="absolute top-full left-0 z-50 mt-1 w-72 max-w-[calc(100vw-1rem)] rounded-md border border-border bg-surface p-1 shadow-lg"
                  data-testid="layout-switcher-panel"
                >
                  <TickerRow stacked :active-index="_activePane" @select="onLayoutSwitcherSelect" />
                </div>
              </template>
            </div>
          </template>
        </ChartPane>
      </div>
      <!-- The right rail is the watchlist alone: the active symbol's
           fundamentals live behind the panel's drill-in entry, so the
           rail's resting state stays the list for every symbol. -->
      <div v-if="_isDesktop" class="rail-column flex w-60 shrink-0 flex-col gap-2">
        <WatchlistPanel
          :symbol-id="_activePaneState?.symbolId"
          :source="_activePaneState?.source"
          @load="onWatchlistLoad"
        />
      </div>
    </div>
    <BottomPanel
      v-if="_panelEntries.length > 0"
      :entries="_panelEntries"
      :layout-id="layout.activeId"
      @tester-range-change="onTesterRangeChange"
      @tester-properties-change="onTesterPropertiesChange"
      @tester-trade-select="onTesterTradeSelect"
      @tester-wfo-config-change="onTesterWfoConfigChange"
      @tester-wfo-result-summary-change="onTesterWfoResultSummaryChange"
      @tester-wfo-apply-inputs="onTesterWfoApplyInputs"
      @tester-wfo-preview-inputs="onTesterWfoPreviewInputs"
    />
    <PineEditor v-if="_isDesktop" @applied="onPineRunApplied" />
    <SavePrompt
      v-if="savePrompt.visible && !auth.isAuthenticated"
      @signup="onSavePromptSignup"
      @dismiss="savePrompt.dismiss()"
    />
    <GuestSignupModal
      v-if="guestSignupModal.visible && !auth.isAuthenticated"
      @signup="onGuestSignupModalSignup"
      @dismiss="guestSignupModal.dismiss()"
    />
    <ResultsView v-if="_resultsOpen" @close="_resultsOpen = false" @open-mcp="openMcp" />
    <AlertsView
      v-if="_alertsOpen"
      :initial-symbol-id="_activePaneState?.symbolId"
      :initial-timeframe="_activePaneState?.timeframe"
      @close="_alertsOpen = false"
    />
    <PaperView v-if="_paperOpen" @close="_paperOpen = false" />
    <McpView v-if="_mcpOpen" @close="_mcpOpen = false" />
    <DocsView v-if="_docsOpen" @close="_docsOpen = false" />
    <FeedbackDialog v-if="_feedbackOpen" @close="_feedbackOpen = false" />
    <FeedbackInboxView v-if="_feedbackInboxOpen" @close="_feedbackInboxOpen = false" />
    <WatchlistPanel
      v-if="_watchlistOpen && !_isDesktop"
      overlay
      :symbol-id="_activePaneState?.symbolId"
      :source="_activePaneState?.source"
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
        :aria-label="t('chart.sheet.closeMenu')"
        data-testid="sheet-backdrop"
        @click="_sheetOpen = false"
      />
      <section
        class="absolute inset-x-0 bottom-0 max-h-[82dvh] overflow-y-auto rounded-t-2xl border-t border-border bg-surface p-2 pb-[var(--safe-area-inset-bottom)]"
        data-testid="tools-sheet"
        :aria-label="t('chart.sheet.menu')"
      >
        <div class="mb-1 flex min-h-11 items-center gap-2 px-1">
          <h2 class="text-body font-semibold">{{ t('chart.sheet.menu') }}</h2>
          <span class="flex-1" />
          <AppButton
            :icon="PhX"
            :tooltip="t('chart.sheet.closeMenu')"
            variant="ghost"
            testid="sheet-close"
            @click="_sheetOpen = false"
          />
        </div>
        <p class="sheet-group-label">{{ t('chart.sheet.chartGroup') }}</p>
        <button
          type="button"
          class="sheet-row"
          :disabled="layout.panes.length >= MAX_PANES"
          data-testid="sheet-add-pane"
          @click="onSheetAddPane"
        >
          <PhPlus :size="18" aria-hidden="true" />
          {{ t('chart.sheet.addPane') }}
        </button>
        <button
          v-if="layout.panes.length > 1"
          type="button"
          class="sheet-row"
          data-testid="sheet-remove-pane"
          @click="onSheetRemovePane"
        >
          <PhX :size="18" aria-hidden="true" />
          {{ t('chart.sheet.removeCurrentPane') }}
        </button>
        <template v-if="_activeStudies.length > 0">
          <p class="sheet-group-label">{{ t('chart.sheet.studiesGroup') }}</p>
          <div
            v-for="study in _activeStudies"
            :key="studyInstanceId(study)"
            class="sheet-row"
            :data-testid="`sheet-study-${studyInstanceId(study)}`"
          >
            <span class="min-w-0 flex-1 truncate">{{ study.name }}</span>
            <AppButton
              :icon="PhSlidersHorizontal"
              :tooltip="t('chart.pane.studySettings')"
              variant="ghost"
              :testid="`sheet-study-settings-${studyInstanceId(study)}`"
              @click="onSheetStudySettings(studyInstanceId(study))"
            />
            <AppButton
              :icon="PhX"
              :tooltip="t('chart.pane.removeStudy')"
              variant="ghost"
              :testid="`sheet-study-remove-${studyInstanceId(study)}`"
              @click="onSheetStudyRemove(studyInstanceId(study))"
            />
          </div>
        </template>
        <p class="sheet-group-label">{{ t('chart.sheet.layoutGroup') }}</p>
        <button
          type="button"
          class="sheet-row"
          data-testid="sheet-load-layout"
          :aria-expanded="_loadListOpen"
          @click="_loadListOpen = !_loadListOpen"
        >
          <PhFolderOpen :size="18" aria-hidden="true" />
          {{ t('layout.loadLayout') }}
          <span class="min-w-0 flex-1 truncate text-right text-body text-muted">
            {{ layout.name }}
          </span>
        </button>
        <template v-if="_loadListOpen">
          <p v-if="layout.layouts.length === 0" class="px-2 py-1 text-body text-muted">
            {{ t('layout.noSavedLayouts') }}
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
        <label class="flex flex-col gap-1 px-2 py-1 text-body text-muted">
          {{ t('layout.layoutName') }}
          <input
            v-model="_sheetNameDraft"
            type="text"
            :aria-label="t('layout.layoutName')"
            data-testid="sheet-layout-name"
            maxlength="60"
            class="w-full min-w-0 rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg outline-none focus:border-accent"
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
          {{ t('layout.newLayout') }}
        </button>
        <button
          type="button"
          class="sheet-row"
          :disabled="layout.activeId === undefined"
          data-testid="sheet-layout-delete"
          @click="onSheetDeleteLayout"
        >
          <PhTrash :size="18" aria-hidden="true" />
          {{ t('layout.deleteLayout') }}
        </button>
        <p class="sheet-group-label">{{ t('chart.sheet.appGroup') }}</p>
        <button type="button" class="sheet-row" data-testid="sheet-results" @click="openResults">
          <PhChartLineUp :size="18" aria-hidden="true" />
          {{ t('chart.header.results') }}
        </button>
        <button type="button" class="sheet-row" data-testid="sheet-alerts" @click="openAlerts">
          <PhBell :size="18" aria-hidden="true" />
          {{ t('chart.header.priceAlerts') }}
        </button>
        <button type="button" class="sheet-row" data-testid="sheet-paper" @click="openPaper">
          <PhArrowsLeftRight :size="18" aria-hidden="true" />
          {{ t('paper.title') }}
        </button>
        <button type="button" class="sheet-row" data-testid="sheet-mcp" @click="openMcp">
          <PhPlugsConnected :size="18" aria-hidden="true" />
          {{ t('chart.header.mcpAccess') }}
        </button>
        <button type="button" class="sheet-row" data-testid="sheet-docs" @click="openDocs">
          <PhBookOpen :size="18" aria-hidden="true" />
          {{ t('chart.header.documentation') }}
        </button>
        <!-- The language is picked right here in the menu; there
             is no settings screen behind it any more. -->
        <div class="sheet-row" data-testid="sheet-language-row">
          <PhGlobe :size="18" aria-hidden="true" />
          <span class="min-w-0 flex-1">{{ t('common.language') }}</span>
          <select
            class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg"
            :value="settings.language"
            data-testid="sheet-language"
            :aria-label="t('common.language')"
            @change="settings.setLanguage(($event.target as HTMLSelectElement).value)"
          >
            <option value="en">English</option>
            <option value="de">Deutsch</option>
            <option value="es">Español</option>
            <option value="hi">हिन्दी</option>
          </select>
        </div>
        <button
          type="button"
          class="sheet-row"
          data-testid="sheet-theme-toggle"
          @click="toggleAppTheme"
        >
          <PhSun v-if="settings.appTheme === 'dark'" :size="18" aria-hidden="true" />
          <PhMoon v-else :size="18" aria-hidden="true" />
          {{
            settings.appTheme === 'dark'
              ? t('chart.header.themeLight')
              : t('chart.header.themeDark')
          }}
        </button>
        <button type="button" class="sheet-row" data-testid="sheet-feedback" @click="openFeedback">
          <PhChatText :size="18" aria-hidden="true" />
          {{ t('chart.header.feedback') }}
        </button>
        <button
          v-if="auth.user?.isAdmin"
          type="button"
          class="sheet-row"
          data-testid="sheet-feedback-inbox"
          @click="openFeedbackInbox"
        >
          <PhTray :size="18" aria-hidden="true" />
          {{ t('chart.header.feedbackInbox') }}
        </button>
        <button
          v-if="auth.isAuthenticated"
          type="button"
          class="sheet-row"
          data-testid="sheet-sign-out"
          @click="signOut"
        >
          <PhSignOut :size="18" aria-hidden="true" />
          {{ t('account.signOut') }}
        </button>
        <button
          v-if="!auth.isAuthenticated"
          type="button"
          class="sheet-row"
          data-testid="sheet-sign-up"
          @click="openAuth('register')"
        >
          <PhUserPlus :size="18" aria-hidden="true" />
          {{ t('account.signUpToSave') }}
        </button>
        <button
          v-if="!auth.isAuthenticated"
          type="button"
          class="sheet-row"
          data-testid="sheet-log-in"
          @click="openAuth('sign-in')"
        >
          <PhSignIn :size="18" aria-hidden="true" />
          {{ t('account.logIn') }}
        </button>
        <p class="px-2 pt-2 pb-1 text-label text-muted" data-testid="sheet-info">
          <template v-if="auth.isAuthenticated">
            {{ auth.user?.email }}<span v-if="_sheetSaveText"> · {{ _sheetSaveText }}</span>
          </template>
          <template v-else>
            {{ t('account.guestNote') }}<span v-if="_sheetSaveText"> · {{ _sheetSaveText }}</span>
          </template>
        </p>
      </section>
    </div>
    <nav
      v-if="_isPhone"
      class="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-border bg-surface pb-[var(--safe-area-inset-bottom)]"
      :aria-label="t('chart.tabs.mainNavigation')"
      data-testid="tab-bar"
    >
      <button
        type="button"
        class="tab-button"
        :data-active="!_watchlistOpen && !_pineOpen && !_sheetOpen"
        data-testid="tab-chart"
        @click="onTabChart"
      >
        <PhChartLine :size="22" aria-hidden="true" />
        <span>{{ t('chart.tabs.chart') }}</span>
      </button>
      <button
        type="button"
        class="tab-button"
        :data-active="_watchlistOpen"
        data-testid="tab-watchlist"
        @click="onTabWatchlist"
      >
        <PhListBullets :size="22" aria-hidden="true" />
        <span>{{ t('watchlist.title') }}</span>
      </button>
      <button
        type="button"
        class="tab-button"
        :data-active="_pineOpen"
        data-testid="tab-pine"
        @click="onTabPine"
      >
        <PhCode :size="22" aria-hidden="true" />
        <span>{{ t('chart.tabs.pine') }}</span>
      </button>
      <button
        type="button"
        class="tab-button"
        :data-active="_sheetOpen"
        data-testid="tab-menu"
        @click="_sheetOpen = !_sheetOpen"
      >
        <PhDotsThreeVertical :size="22" aria-hidden="true" />
        <span>{{ t('chart.tabs.menu') }}</span>
      </button>
    </nav>
  </main>
</template>

<style scoped>
/* Fullscreen chart grid: the browser paints the fullscreen backdrop
   black, so the grid carries the app background itself, and its rows
   stretch the panes over the full height. Outside fullscreen the grid
   is content-sized and the rows follow the panes' own heights. */
.pane-grid:fullscreen {
  background: var(--color-bg);
  padding: 0.5rem;
  grid-auto-rows: minmax(0, 1fr);
}

@media (min-width: 769px) {
  /* The desktop shell is viewport-fitted the way the phone's is:
     the view takes exactly the dynamic viewport height and the pane
     area flexes into what the toolbars and the bottom rows leave of
     it, so the pane stack fills the stage at every window size
     instead of sizing itself by its content -- a stack taller than
     the window pushed the page into a scroll and a shorter one left
     the leftover height dead under the last pane. The grid's rows
     share the area the same way its columns already do. The right
     rail keeps its content height beside the stretched grid and
     scrolls internally once it outgrows the area.
     The pane area keeps a floor of its own, though: the fitted
     shell budgets the rows it knows, and the strategy tester plus
     the editor dock together can outgrow a short window (a laptop's
     900px) -- with a zero floor the flex shrank the pane area to
     nothing and the tester laid itself over the chart, the phone
     rule ("its content can never push the chart into a strip")
     broken on the desktop. Past the floor the column overflows
     into a page scroll instead, so the chart always keeps its
     stage and the rows below it stay reachable. */
  .chart-view-main {
    height: 100dvh;
    min-height: 100dvh;
  }

  .pane-area {
    flex: 1 1 auto;
    min-height: 40dvh;
    align-items: stretch;
  }

  .pane-grid {
    grid-auto-rows: minmax(0, 1fr);
    min-height: 0;
  }

  .pane-area > .rail-column {
    align-self: flex-start;
    max-height: 100%;
    overflow-y: auto;
  }
}

@media (max-width: 768px) {
  /* The phone pane column must end exactly where the fixed tab bar
     begins: the view takes the dynamic viewport height, reserves the
     tab bar's exact height (50px buttons + 1px border + safe area) as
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
}

/* The button is only as tall as its content needs: a taller box
   centres the icon and label and strands the leftover height as a
   dead band of bar surface under the labels. The label's line box
   is pinned for the same reason -- the default line height adds
   phantom space under the glyphs. The safe-area inset in the bar's
   own bottom padding is the only space left below the labels. */
.tab-button {
  display: flex;
  min-height: 50px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  font-size: var(--text-caption);
  line-height: 1;
  color: var(--color-muted);
}

.tab-button[data-active='true'] {
  color: var(--color-accent);
  font-weight: 600;
  box-shadow: inset 0 2px 0 var(--color-accent);
}

.sheet-group-label {
  padding: 0.5rem 0.5rem 0.25rem;
  font-size: var(--text-caption);
  font-weight: 600;
  letter-spacing: var(--tracking-label);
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
  font-size: var(--text-body);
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

@media (max-width: 480px) {
  /* The pane tab is one line now: symbol and timeframe share it and
     the symbol truncates. The source is the first label to give --
     on a narrow phone it is what pushes the line over, and the
     tab's title and aria-label still carry it. */
  .pane-tab-source {
    display: none;
  }
}

@media (max-width: 430px) {
  :deep(.compact-watchlist-button > span) {
    display: none;
  }
}
</style>
