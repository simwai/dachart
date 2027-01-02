<script setup lang="ts">
import {
  PhCaretDown,
  PhChartLineUp,
  PhCheck,
  PhDotsThreeVertical,
  PhFileCsv,
  PhFilePdf,
  PhGearSix,
  PhInfo,
  PhListBullets,
  PhShuffle,
  PhSpinner,
  PhSteps,
  PhX,
} from '@phosphor-icons/vue'
import {
  AreaSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts'
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { fundingHistoryResponseSchema, type FundingRatePoint } from '@dachart/shared/api-types.js'
import { computeFundingReport } from '@dachart/shared/funding.js'
import { type FundingRange } from '@dachart/shared/funding-range.interface.js'
import { type FundingReport } from '@dachart/shared/funding-report.interface.js'
import type { CandleSource } from '@dachart/shared/candle-schemas.js'
import { toPineTimeframe } from '@dachart/shared/pine.js'
import { type PineInputValue } from '@dachart/shared/pine-input-value.type.js'
import { type PineCandle } from '@dachart/shared/pine-candle.interface.js'
import { type PinePropertyView } from '@dachart/shared/pine-property-view.interface.js'
import { type PineRunResult } from '@dachart/shared/pine-run-result.interface.js'
import { type PineTradeView } from '@dachart/shared/pine-trade-view.interface.js'
import type { WfoConfig, WfoResultSummary } from '@dachart/shared/wfo.js'
import { type WfoApplyRequest } from '../pine/wfo-apply-request.interface'
import { computeStrategyMetrics } from '@dachart/shared/strategy-metrics-helpers.js'
import { type StrategySideMetrics } from '@dachart/shared/strategy-side-metrics.interface.js'
import { openPositionPnl } from '@dachart/shared/open-position-pnl.js'
import { computeTradeExcursions } from '@dachart/shared/trade-excursions.js'
import { runMonteCarlo } from '@dachart/shared/monte-carlo.js'
import { type MonteCarloMethod } from '@dachart/shared/monte-carlo-method.type.js'
import { type MonteCarloResult } from '@dachart/shared/monte-carlo-result.interface.js'
import {
  isTesterPropertyKey,
  propertyByKey,
  propertyOverridesFromDraft,
  validatePropertyValue,
  type TesterProperties,
} from '@dachart/shared/tester-properties.js'
import { type TesterPropertyError } from '@dachart/shared/tester-property-error.type.js'
import {
  candlesInWindow,
  filterResultToWindow,
  formatTesterRangeLabel,
  resolveTesterWindow,
  testerDataBounds,
  TESTER_RANGE_PRESETS,
  type TesterRangePreset,
  type TesterRangeSelection,
} from '@dachart/shared/tester-range.js'
import { ANALYTICS_EVENT, trackAnalyticsEvent } from '../analytics'
import { getJson } from '../api/http-client'
import { formatNumber } from '../i18n'
import { testerRangeLabelText, testerRangeMessages } from '../i18n/tester-range-label'
import { formatIsoMinute } from '../utils/format/time-format'
import {
  applyChartTheme,
  CHART_FONT_FAMILY,
  CHART_FONT_SIZE_PX,
  chartThemeFor,
} from '../utils/chart/chart-theme'
import { buildTesterCsv, downloadTesterExport, testerExportFilename } from '../pine/tester-export'
import { type TesterExportContext } from '../pine/tester-export-context.interface.js'
import { type TesterCoverage } from '../pine/tester-coverage.interface.js'
import {
  closeTesterRangeDraft,
  EMPTY_TESTER_RANGE_DRAFT,
  openTesterRangeDraft,
  resolveTesterRangeDraft,
  syncTesterRangeDraft,
  testerRangeDraftCommit,
  testerRangeDraftError,
} from '../pine/tester-range-draft-helpers'
import { type TesterRangeDraft } from '../pine/tester-range-draft.interface'
import { buildTesterStrategyMenu } from '../pine/tester-strategy-menu'
import { type TesterStrategyOption } from '../pine/tester-strategy-option.interface.js'
import { buildTesterReportPdf } from '../pine/tester-report-pdf'
import { useAuthStore } from '../stores/auth-store'
import { useSettingsStore } from '../stores/settings-store'
import DensityToggle from './density-toggle.vue'
import FieldHelp from './field-help.vue'
import MonteCarloFanChart from './monte-carlo-fan-chart.vue'
import SternFormula from './stern-formula.vue'
import WfoPanel from './wfo-panel.vue'

interface Props {
  result: PineRunResult
  /** The bars the run executed on; feeds the Buy & Hold figure. */
  candles?: readonly PineCandle[]
  /** App timeframe spelling of those bars; annualises the ratios. */
  timeframe?: string
  /** The strategy's name, shown as the heading when several testers
   * share the bottom panel and each needs its own title. */
  heading?: string
  /**
   * The visible strategies on the chart, the heading's switch
   * between them: the name itself opens the menu of them, with a
   * single entry as much as with several. Absent (no strategies)
   * the name stays a plain heading.
   */
  strategies?: readonly TesterStrategyOption[] | undefined
  /** Key of the strategy in `strategies` whose run this tester shows. */
  activeStrategyKey?: string | undefined
  /** Symbol the run traded, on the funding source named by `source`;
   * absent = no funding history exists for the pane's market, so the
   * funding figures stay hidden. */
  symbolId?: string | undefined
  source?: CandleSource | undefined
  /** The pane's candle source, ungated (see TesterPanelEntry):
   * the walk-forward panel's market mapping reads it, while
   * `source` above keeps steering only the funding fetch. */
  marketSource?: CandleSource | undefined
  /**
   * The measured window, controlled by the owner of the layout entry
   * so it persists with the strategy instance. Absent = this tester
   * keeps its own selection for the session.
   */
  testerRange?: TesterRangeSelection | undefined
  /**
   * The property overrides the run used, controlled by the owner the
   * same way as the range. Absent = this tester keeps its own
   * overrides for the session.
   */
  testerProperties?: TesterProperties | undefined
  /**
   * What the run's own history load actually covered, stated in the
   * header so the measured span is never implied. Absent while the
   * full-history run is still loading (the chart run is on show).
   */
  coverage?: TesterCoverage | undefined
  /**
   * A full-history load (or the re-run it feeds) is in flight: the
   * header shows a loading line, because the run on display is the
   * previous one until the new run lands. Absent = nothing loading.
   */
  loading?: boolean | undefined
  /**
   * The strategy's script source, which the walk-forward mode runs
   * its candidates from. Absent = the entry cannot offer WFO (its
   * owner did not supply the source), so the button stays hidden.
   */
  scriptSource?: string | undefined
  /** The pane's symbol, the run identity WFO candidates execute on. */
  symbol?: string | undefined
  /** The walk-forward config stored on the layout instance. */
  wfoConfig?: WfoConfig | undefined
  /** The headline summary of the instance's last WFO result. */
  wfoResultSummary?: WfoResultSummary | undefined
  /** The tester entry key of this instance, forwarded to the
   * optimisation panel for its one-job rule and apply/preview
   * emits. Absent for a standalone entry (nothing to apply to). */
  instanceKey?: string | undefined
  /** The instance's stored input overrides, forwarded to the
   * optimisation panel for its pre-run overwrite warning. */
  instanceInputs?: Readonly<Record<string, PineInputValue>> | undefined
}

const props = defineProps<Props>()

const { t } = useI18n()

const emit = defineEmits<{
  rangeChange: [range: TesterRangeSelection]
  propertiesChange: [properties: TesterProperties]
  strategyChange: [key: string]
  tradeSelect: [trade: PineTradeView]
  wfoConfigChange: [config: WfoConfig]
  wfoResultSummaryChange: [instanceKey: string | undefined, summary: WfoResultSummary]
  wfoApplyInputs: [instanceKey: string | undefined, request: WfoApplyRequest]
  wfoPreviewInputs: [
    instanceKey: string | undefined,
    inputs: Readonly<Record<string, PineInputValue>>,
  ]
  wfoOpenChange: [open: boolean]
}>()

const MAX_TRADE_ROWS = 200

const _localRange = ref<TesterRangeSelection>({ preset: 'all' })
const _selection = computed<TesterRangeSelection>(() => props.testerRange ?? _localRange.value)

function applyRange(range: TesterRangeSelection): void {
  if (props.testerRange !== undefined) {
    emit('rangeChange', range)
  } else {
    _localRange.value = range
  }
}

// A properties change re-runs the strategy, which only the owner can
// do, so it always goes out as an emit; the tester reads the values a
// run used back from the result's property rows, never from a local
// copy of the overrides.
function applyProperties(properties: TesterProperties): void {
  emit('propertiesChange', properties)
}

const _bounds = computed(() => testerDataBounds(props.candles))
const _resolution = computed(() =>
  resolveTesterWindow(_selection.value, _bounds.value, testerRangeMessages()),
)
const _window = computed(() =>
  _resolution.value.status === 'ok' ? _resolution.value.window : undefined,
)

// Walk-forward is a mode beside the normal tester view: the same
// panel, the same instance, but the batch procedure owns the body
// while it is open. Its data window is the tester's resolved range,
// so a WFO run measures exactly the window the tester is showing.
// Neither side unmounts on the switch: tearing the tester body
// down and rebuilding it on every toggle blocked the main thread
// for seconds on a slow phone, so both stay mounted and the
// switch only flips which one is visible. The WFO side mounts
// lazily at its first open, because most tester views never open
// it and its form has no reason to tax every tester render.
const _wfoOpen = ref(false)
const _wfoMounted = ref(false)
const _wfoCandles = computed<readonly PineCandle[]>(() => {
  if (props.candles === undefined) {
    return []
  }
  return _window.value === undefined
    ? props.candles
    : (candlesInWindow(props.candles, _window.value) ?? [])
})

watch(_wfoOpen, (open) => {
  emit('wfoOpenChange', open)
  if (open) {
    _wfoMounted.value = true
    // Counted at the toggle, not inside the panel, so the count
    // survives panel restructures: opening walk-forward at all is
    // the usage signal, independent of what the panel shows.
    trackAnalyticsEvent(ANALYTICS_EVENT.wfoOpened)
  }
})

// The range filters the finished run, so the strategy's calculation
// keeps its full warm-up; only trades entered inside the window are
// counted (see tester-range.ts for the rule).
const _rangedResult = computed<PineRunResult>(() =>
  _window.value === undefined ? props.result : filterResultToWindow(props.result, _window.value),
)

const _windowCandles = computed(() =>
  _window.value === undefined ? props.candles : candlesInWindow(props.candles, _window.value),
)

const _metrics = computed(() =>
  computeStrategyMetrics(_rangedResult.value, {
    timeframe: props.timeframe,
    candles: _windowCandles.value,
  }),
)
const _trades = computed(() => _rangedResult.value.trades)
const _shownTrades = computed(() => _trades.value.slice(-MAX_TRADE_ROWS).reverse())

// The full list's position of every shown trade (its trade number)
// and the running P&L total at it, keyed by the trade object itself:
// the shown rows are a reversed slice of the same objects, so
// identity survives the slice where a row index would not.
const _tradeNumbers = computed(
  () => new Map<PineTradeView, number>(_trades.value.map((trade, index) => [trade, index + 1])),
)
const _cumulativePnl = computed(() => {
  const totals = new Map<PineTradeView, number>()
  let running = 0
  for (const trade of _trades.value) {
    running += trade.pnl
    totals.set(trade, running)
  }
  return totals
})

// Each shown trade's excursion (MAE/MFE), read from the run's own
// candles between its entry and exit bars. The bar indices were
// recorded against the full series, so the full series is the
// lookup base even when a range window is selected — the filter
// keeps the trades whole, entry and exit together.
const _excursions = computed(() => computeTradeExcursions(_shownTrades.value, props.candles))

// One excursion figure the way the metrics grid pairs its
// absolutes: the money value with its percent in parens.
function excursionDisplay(value: number, percent: number | undefined): string {
  return percent === undefined ? format(value) : `${format(value)} (${pct(percent)})`
}

function tradeMaeDisplay(trade: PineTradeView): string {
  const excursion = _excursions.value.get(trade)
  return excursion === undefined ? '—' : excursionDisplay(excursion.mae, excursion.maePct)
}

function tradeMfeDisplay(trade: PineTradeView): string {
  const excursion = _excursions.value.get(trade)
  return excursion === undefined ? '—' : excursionDisplay(excursion.mfe, excursion.mfePct)
}

// A trade's own return: its P&L against the money it tied up at
// entry (TradingView's per-trade Return definition).
function tradeReturnPct(trade: PineTradeView): number | undefined {
  const size = Math.abs(trade.qty * trade.entryPrice)
  return size > 0 ? (trade.pnl / size) * 100 : undefined
}

// Duration in bars where the run recorded them (TradingView's
// reading); the elapsed time is the fallback for runs whose trades
// carry no bar indices.
function tradeDuration(trade: PineTradeView): string {
  if (trade.entryBarIndex !== undefined && trade.exitBarIndex !== undefined) {
    return String(trade.exitBarIndex - trade.entryBarIndex)
  }
  const ms = trade.exitTimeMs - trade.entryTimeMs
  if (ms < 0) {
    return '—'
  }
  const minutes = Math.round(ms / 60_000)
  if (minutes < 60) {
    return `${minutes}m`
  }
  const hours = Math.floor(minutes / 60)
  if (hours < 48) {
    return `${hours}h ${minutes % 60}m`
  }
  return `${Math.floor(hours / 24)}d ${hours % 24}h`
}

// Monte Carlo over the shown result's closed trades: the risk
// layer of research job 445 as a tester surface. It runs only on
// the run button, never as a computed: the simulation is paths ×
// trades of plain-array work, and a reactive trigger would rerun
// it on every unrelated render. The seed names the shuffle, so a
// shown result can be replayed exactly; the reshuffle button is
// the deliberate step to the next shuffle.
const MC_MIN_TRADES = 10
const MC_SEED_BASE = 445
const _mcMethod = ref<MonteCarloMethod>('permutation')
const _mcPaths = ref(1000)
const _mcRuinPct = ref(25)
const _mcSeed = ref(MC_SEED_BASE)
const _mcResult = shallowRef<MonteCarloResult | undefined>(undefined)
const _mcBlocked = ref(false)

// A new result (or a new range over it) retires a shown
// simulation: it described another trade list, so it goes away
// instead of quietly describing trades no longer on screen.
watch(_trades, () => {
  _mcResult.value = undefined
  _mcBlocked.value = false
})

// The chart's ruin line belongs to the shown result, not to the
// current select state: it uses the run's own ruin percent, so
// moving the select afterwards never redraws a result the user
// is still reading.
const _mcRuinFloor = computed(() => {
  const result = _mcResult.value
  const start = _rangedResult.value.equity[0]?.equity
  if (result === undefined || start === undefined) {
    return undefined
  }
  return start * (1 - result.ruinDrawdownPct / 100)
})

function runMonteCarloNow(reshuffle: boolean): void {
  const start = _rangedResult.value.equity[0]?.equity
  const trades = _trades.value
  if (start === undefined || start <= 0 || trades.length < MC_MIN_TRADES) {
    return
  }
  if (reshuffle) {
    _mcSeed.value += 1
  }
  // The fractions snapshot happens here, once, in the click
  // handler: each trade's P&L against the equity it closed
  // against, walked in the recorded order over plain values. The
  // simulation then runs over plain arrays only, never over the
  // reactive trade list — the fold-freeze lesson.
  const fractions: number[] = []
  let equity = start
  for (const trade of trades) {
    if (equity <= 0) {
      // The recorded account was already gone before this trade:
      // there is no honest base for its size, so the surface says
      // so instead of simulating on a guessed one.
      _mcBlocked.value = true
      _mcResult.value = undefined
      return
    }
    fractions.push(trade.pnl / equity)
    equity += trade.pnl
  }
  _mcBlocked.value = false
  _mcResult.value = runMonteCarlo({
    returns: fractions,
    startEquity: start,
    paths: _mcPaths.value,
    method: _mcMethod.value,
    seed: _mcSeed.value,
    ruinDrawdownPct: _mcRuinPct.value,
  })
  trackAnalyticsEvent(ANALYTICS_EVENT.monteCarloRun, {
    method: _mcMethod.value,
    paths: _mcPaths.value,
  })
}

const _mcCells = computed(() => {
  const result = _mcResult.value
  const start = _rangedResult.value.equity[0]?.equity
  if (result === undefined || start === undefined || start <= 0) {
    return []
  }
  const change = (value: number): string => pct((value / start - 1) * 100)
  return [
    {
      label: t('tester.monteCarlo.medianFinal'),
      display: format(result.finalMedian),
      subDisplay: change(result.finalMedian),
      testid: 'tester-mc-median',
    },
    {
      label: t('tester.monteCarlo.badCaseFinal'),
      display: format(result.finalP5),
      subDisplay: change(result.finalP5),
      testid: 'tester-mc-bad-case',
    },
    {
      label: t('tester.monteCarlo.bestCaseFinal'),
      display: format(result.finalP95),
      subDisplay: change(result.finalP95),
      testid: 'tester-mc-best-case',
    },
    {
      label: t('tester.monteCarlo.recordedFinal'),
      display: format(result.finalRecorded),
      subDisplay: change(result.finalRecorded),
      testid: 'tester-mc-recorded',
    },
    {
      label: t('tester.monteCarlo.maxDrawdownMedian'),
      display: pct(result.maxDrawdownMedianPct),
      subDisplay: undefined,
      testid: 'tester-mc-dd-median',
    },
    {
      label: t('tester.monteCarlo.maxDrawdownP90'),
      display: pct(result.maxDrawdownP90Pct),
      subDisplay: undefined,
      testid: 'tester-mc-dd-p90',
    },
    {
      label: t('tester.monteCarlo.ruinProbability'),
      display: pct(result.ruinProbabilityPct),
      subDisplay: undefined,
      testid: 'tester-mc-ruin',
    },
  ]
})

// The trade the user last jumped to from the list: its row stays
// lit so the list and the chart agree on which trade is being
// looked at. The jump itself is the owner's (the chart lives
// there); this component only names the trade.
const _selectedTradeKey = ref<string | undefined>(undefined)

function tradeRowKey(trade: PineTradeView): string {
  return `${trade.entryTimeMs}-${trade.exitTimeMs}-${trade.id}`
}

function onTradeSelect(trade: PineTradeView): void {
  _selectedTradeKey.value = tradeRowKey(trade)
  emit('tradeSelect', trade)
}
const _open = computed(() => _rangedResult.value.openPosition)

// The open position marked at the last close of the measured
// window's bars: the open-profit figure on the position's own row.
const _openPnl = computed(() =>
  _open.value === undefined
    ? undefined
    : openPositionPnl(_open.value, _windowCandles.value?.[_windowCandles.value.length - 1]?.close),
)

const _rangeLabel = computed(() =>
  _window.value === undefined
    ? ''
    : formatTesterRangeLabel(
        _window.value,
        _trades.value.length,
        testerRangeLabelText(_trades.value.length),
      ),
)

const _customDraftState = ref<TesterRangeDraft>(EMPTY_TESTER_RANGE_DRAFT)
const _customOpen = computed(() => _customDraftState.value.open)
const _customFrom = computed({
  get: () => _customDraftState.value.from,
  set: (value: string) => {
    _customDraftState.value = { ..._customDraftState.value, from: value }
  },
})
const _customTo = computed({
  get: () => _customDraftState.value.to,
  set: (value: string) => {
    _customDraftState.value = { ..._customDraftState.value, to: value }
  },
})

watch(
  _selection,
  (selection) => {
    _customDraftState.value = syncTesterRangeDraft(_customDraftState.value, selection)
  },
  { immediate: true },
)

const _customResolution = computed(() =>
  resolveTesterRangeDraft(_customDraftState.value, _bounds.value, testerRangeMessages()),
)
const _customError = computed(() =>
  testerRangeDraftError(_customDraftState.value, _customResolution.value),
)

function onPreset(preset: TesterRangePreset): void {
  if (preset === 'custom') {
    _customDraftState.value = openTesterRangeDraft(_customDraftState.value, _bounds.value)
    commitCustom()
    return
  }
  _customDraftState.value = closeTesterRangeDraft(_customDraftState.value)
  applyRange({ preset })
}

function commitCustom(): void {
  const range = testerRangeDraftCommit(_customDraftState.value, _customResolution.value)
  if (range !== undefined) {
    applyRange(range)
  }
}

// The presets and the two exports each sit behind one menu, the
// pattern the script picker established: the header carries the
// active preset's name and the resolved window label, and the six
// choices cost no row of their own.
const _rangeMenuOpen = ref(false)
const _exportMenuOpen = ref(false)
const _strategyMenuOpen = ref(false)

// The heading names the strategy on show and is always the
// switch between the visible ones, because the pick is the
// heading's own question. The pick itself belongs to the
// owner: switching only asks for another stored entry's run, so
// nothing re-runs.
const _strategyMenu = computed(() =>
  buildTesterStrategyMenu(props.strategies ?? [], props.activeStrategyKey),
)
const _displayName = computed(
  () => _strategyMenu.value.active?.name ?? props.heading ?? t('tester.title'),
)

function toggleStrategyMenu(): void {
  _strategyMenuOpen.value = !_strategyMenuOpen.value
  _rangeMenuOpen.value = false
  _exportMenuOpen.value = false
}

function onStrategyFromMenu(key: string): void {
  _strategyMenuOpen.value = false
  emit('strategyChange', key)
}

const _activePreset = computed<TesterRangePreset>(() =>
  _customOpen.value ? 'custom' : _selection.value.preset,
)

function toggleRangeMenu(): void {
  _rangeMenuOpen.value = !_rangeMenuOpen.value
  _exportMenuOpen.value = false
  _strategyMenuOpen.value = false
}

function toggleExportMenu(): void {
  _exportMenuOpen.value = !_exportMenuOpen.value
  _rangeMenuOpen.value = false
  _strategyMenuOpen.value = false
}

function onPresetFromMenu(preset: TesterRangePreset): void {
  _rangeMenuOpen.value = false
  onPreset(preset)
}

const auth = useAuthStore()
const settings = useSettingsStore()

type FundingState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | {
      readonly status: 'ready'
      readonly points: readonly FundingRatePoint[]
      readonly range: FundingRange
    }
  | { readonly status: 'unavailable' }

const _fundingState = ref<FundingState>({ status: 'idle' })
let _fundingRequest = 0

const _fundingRange = computed<FundingRange | undefined>(() => {
  if (props.symbolId === undefined || _rangedResult.value.trades.length === 0) {
    return undefined
  }
  let sinceMs = Number.POSITIVE_INFINITY
  let untilMs = Number.NEGATIVE_INFINITY
  for (const trade of _rangedResult.value.trades) {
    sinceMs = Math.min(sinceMs, trade.entryTimeMs)
    untilMs = Math.max(untilMs, trade.exitTimeMs)
  }
  return { sinceMs, untilMs }
})

async function loadFunding(
  symbolId: string,
  source: CandleSource | undefined,
  range: FundingRange,
): Promise<void> {
  const request = ++_fundingRequest
  // Funding history is public market data like the candles, so a
  // guest's tester computes the same funding report as an account's.
  const token = auth.accessToken
  _fundingState.value = { status: 'loading' }
  const path =
    `/funding/crypto?symbolId=${encodeURIComponent(symbolId)}` +
    `&sinceMs=${range.sinceMs}&untilMs=${range.untilMs}` +
    (source === undefined ? '' : `&source=${source}`)
  const result = await getJson(path, fundingHistoryResponseSchema, token)
  // A slower earlier answer must not overwrite the range the tester
  // has since moved on to.
  if (request !== _fundingRequest) {
    return
  }
  _fundingState.value = result.ok
    ? { status: 'ready', points: result.value.points, range }
    : { status: 'unavailable' }
}

watch(
  () => {
    const range = _fundingRange.value
    if (range === undefined || props.symbolId === undefined) {
      return undefined
    }
    const hasToken = auth.accessToken === undefined ? '0' : '1'
    return `${props.source ?? ''}|${props.symbolId}|${range.sinceMs}|${range.untilMs}|${hasToken}`
  },
  (key) => {
    const range = _fundingRange.value
    if (key === undefined || props.symbolId === undefined || range === undefined) {
      _fundingRequest += 1
      _fundingState.value = { status: 'idle' }
      return
    }
    void loadFunding(props.symbolId, props.source, range)
  },
  { immediate: true },
)

const _fundingReport = computed<FundingReport | undefined>(() => {
  const state = _fundingState.value
  if (state.status !== 'ready' || props.candles === undefined) {
    return undefined
  }
  return computeFundingReport(_rangedResult.value.trades, state.points, props.candles, state.range)
})

const _fundingByTrade = computed<ReadonlyMap<PineTradeView, number | null>>(() => {
  const byTrade = new Map<PineTradeView, number | null>()
  const report = _fundingReport.value
  if (report !== undefined) {
    for (const [index, trade] of _rangedResult.value.trades.entries()) {
      byTrade.set(trade, report.perTrade[index] ?? null)
    }
  }
  return byTrade
})

function fundingTotalDisplay(): string {
  const state = _fundingState.value
  if (state.status === 'idle' || state.status === 'loading') {
    return '—'
  }
  const total = _fundingReport.value?.total
  return state.status === 'unavailable' || total === null || total === undefined
    ? t('tester.notAvailable')
    : format(total)
}

function tradeFundingDisplay(trade: PineTradeView): string {
  const value = _fundingByTrade.value.get(trade)
  return value === undefined || value === null ? '—' : format(value)
}

function tradeFundingClass(trade: PineTradeView): string | undefined {
  const tone = toneOf(_fundingByTrade.value.get(trade) ?? undefined)
  return tone === 'long' ? 'text-long' : tone === 'short' ? 'text-short' : undefined
}

function exportContext(): TesterExportContext {
  const fundingReady = _fundingState.value.status === 'ready'
  return {
    strategyName: props.heading ?? props.result.meta?.title ?? t('tester.defaultStrategyName'),
    symbolId: props.symbolId,
    source: props.source,
    timeframe: props.timeframe,
    exportedAt: new Date(),
    properties: _rangedResult.value.properties,
    fundingByTrade:
      props.symbolId === undefined
        ? undefined
        : _rangedResult.value.trades.map((trade) => _fundingByTrade.value.get(trade) ?? null),
    fundingTotal: fundingReady ? (_fundingReport.value?.total ?? null) : null,
  }
}

function onExportCsv(): void {
  const context = exportContext()
  const csv = buildTesterCsv(_rangedResult.value, _metrics.value, context)
  downloadTesterExport(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    testerExportFilename(
      context.strategyName,
      context.symbolId,
      context.timeframe,
      context.exportedAt,
      'csv',
    ),
  )
}

function onExportPdf(): void {
  const context = exportContext()
  const pdf = buildTesterReportPdf(_rangedResult.value, _metrics.value, context)
  downloadTesterExport(
    new Blob([pdf], { type: 'application/pdf' }),
    testerExportFilename(
      context.strategyName,
      context.symbolId,
      context.timeframe,
      context.exportedAt,
      'pdf',
    ),
  )
}

function onExportCsvFromMenu(): void {
  _exportMenuOpen.value = false
  onExportCsv()
}

function onExportPdfFromMenu(): void {
  _exportMenuOpen.value = false
  onExportPdf()
}

// The closed-candles disclosure rides the Pine editor's pattern: one
// short line in the panel, the full statement behind its info icon,
// so it is always present without costing a paragraph of height.
const _disclosureOpen = ref(false)
const _disclosureOpener = ref<HTMLElement | undefined>(undefined)
const _disclosureCloseButton = ref<HTMLButtonElement | undefined>(undefined)

function openDisclosure(event: MouseEvent): void {
  _disclosureOpener.value =
    event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined
  _disclosureOpen.value = true
  void nextTick(() => {
    _disclosureCloseButton.value?.focus()
  })
}

function closeDisclosure(): void {
  _disclosureOpen.value = false
  _disclosureOpener.value?.focus()
  _disclosureOpener.value = undefined
}

// The properties dialog edits the run's strategy properties as a
// draft of raw field text; the typed draft is derived from it, so a
// half-typed number is a validation error in the dialog and never a
// value the runner sees.
const _propertiesOpen = ref(false)
const _propertiesOpener = ref<HTMLElement | undefined>(undefined)
const _propertiesCloseButton = ref<HTMLButtonElement | undefined>(undefined)
const _propDraft = ref<Readonly<Record<string, string>>>({})

const _propertyViews = computed<readonly PinePropertyView[]>(() => props.result.properties)
const _hasProperties = computed(
  () => props.result.meta?.kind === 'strategy' && _propertyViews.value.length > 0,
)

const _propGroups = computed<ReadonlyArray<{ id: string; views: readonly PinePropertyView[] }>>(
  () => {
    const groups: Array<{ id: string; views: PinePropertyView[] }> = []
    for (const view of _propertyViews.value) {
      const id = view.group ?? ''
      const group = groups.find((candidate) => candidate.id === id)
      if (group) {
        group.views.push(view)
      } else {
        groups.push({ id, views: [view] })
      }
    }
    return groups
  },
)

function openProperties(event: MouseEvent): void {
  _propertiesOpener.value =
    event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined
  const draft: Record<string, string> = {}
  for (const view of _propertyViews.value) {
    draft[view.key] = String(view.current)
  }
  _propDraft.value = draft
  _propertiesOpen.value = true
  void nextTick(() => {
    _propertiesCloseButton.value?.focus()
  })
}

function closeProperties(): void {
  _propertiesOpen.value = false
  _propertiesOpener.value?.focus()
  _propertiesOpener.value = undefined
}

function setPropDraft(key: string, raw: string): void {
  _propDraft.value = { ..._propDraft.value, [key]: raw }
}

const _propTypedDraft = computed<Readonly<Record<string, PineInputValue>>>(() => {
  const typed: Record<string, PineInputValue> = {}
  for (const view of _propertyViews.value) {
    const raw = _propDraft.value[view.key] ?? ''
    typed[view.key] = view.type === 'string' ? raw : Number(raw)
  }
  return typed
})

const _propErrors = computed<Readonly<Record<string, TesterPropertyError>>>(() => {
  const errors: Record<string, TesterPropertyError> = {}
  const draft = _propTypedDraft.value as TesterProperties
  for (const view of _propertyViews.value) {
    if (!isTesterPropertyKey(view.key)) {
      continue
    }
    const error = validatePropertyValue(view.key, _propTypedDraft.value[view.key] ?? '', draft)
    if (error !== undefined) {
      errors[view.key] = error
    }
  }
  return errors
})

const _propValid = computed(() => Object.keys(_propErrors.value).length === 0)

function propChanged(view: PinePropertyView): boolean {
  return _propTypedDraft.value[view.key] !== view.declared
}

function resetPropRow(key: string): void {
  const view = _propertyViews.value.find((candidate) => candidate.key === key)
  if (view) {
    setPropDraft(key, String(view.declared))
  }
}

function resetAllProps(): void {
  const draft: Record<string, string> = {}
  for (const view of _propertyViews.value) {
    draft[view.key] = String(view.declared)
  }
  _propDraft.value = draft
}

function applyPropDialog(): void {
  if (!_propValid.value) {
    return
  }
  applyProperties(propertyOverridesFromDraft(_propertyViews.value, _propTypedDraft.value))
  closeProperties()
}

const PROPERTY_LABEL_KEYS: Readonly<Record<string, string>> = {
  initial_capital: 'tester.properties.initialCapital',
  default_qty_type: 'tester.properties.orderSize',
  default_qty_value: 'tester.properties.orderSizeValue',
  pyramiding: 'tester.properties.pyramiding',
  commission_type: 'tester.properties.commissionType',
  commission_value: 'tester.properties.commission',
  slippage: 'tester.properties.slippage',
  risk_free_rate: 'tester.properties.riskFreeRate',
}

function propLabel(view: PinePropertyView): string {
  const key = PROPERTY_LABEL_KEYS[view.key]
  return key === undefined ? view.title : t(key)
}

const PROPERTY_OPTION_KEYS: Readonly<Record<string, string>> = {
  'strategy.fixed': 'tester.properties.qtyFixed',
  'strategy.cash': 'tester.properties.qtyCash',
  'strategy.percent_of_equity': 'tester.properties.qtyPercent',
  'commission.percent': 'tester.properties.commissionPercent',
  'commission.cash_per_contract': 'tester.properties.commissionPerContract',
  'commission.cash_per_order': 'tester.properties.commissionPerOrder',
}

function propOptionLabel(option: string): string {
  const key = PROPERTY_OPTION_KEYS[option]
  return key === undefined ? option : t(key)
}

function propGroupLabel(group: string): string {
  if (group === 'Trading') {
    return t('tester.properties.groupTrading')
  }
  if (group === 'Costs') {
    return t('tester.properties.groupCosts')
  }
  return group
}

function propStep(view: PinePropertyView): string {
  if (view.key === 'initial_capital') {
    return '100'
  }
  if (view.key === 'commission_value' || view.key === 'risk_free_rate') {
    return '0.01'
  }
  if (view.key === 'default_qty_value') {
    return _propTypedDraft.value['default_qty_type'] === 'strategy.cash' ? '10' : '1'
  }
  return view.type === 'integer' ? '1' : 'any'
}

// The unit a value is read in follows its sibling type field for the
// two value rows; the other rows carry the engine's own unit.
function propUnit(view: PinePropertyView): string | undefined {
  if (view.key === 'default_qty_value') {
    const type = _propTypedDraft.value['default_qty_type']
    if (type === 'strategy.percent_of_equity') {
      return '%'
    }
    if (type === 'strategy.cash') {
      return t('tester.properties.qtyCash')
    }
    return t('tester.properties.qtyFixed')
  }
  if (view.key === 'commission_value') {
    const type = _propTypedDraft.value['commission_type']
    if (type === 'commission.percent') {
      return '%'
    }
    if (type === 'commission.cash_per_contract') {
      return t('tester.properties.perContract')
    }
    if (type === 'commission.cash_per_order') {
      return t('tester.properties.perOrder')
    }
    return undefined
  }
  if (view.key === 'slippage') {
    return t('tester.properties.ticks')
  }
  return view.unit !== undefined && view.unit !== '' ? view.unit : undefined
}

function propErrorText(key: string): string | undefined {
  const error = _propErrors.value[key]
  return error === undefined ? undefined : t(`tester.properties.errors.${error}`)
}

function formatPropertyNumber(value: number): string {
  return formatNumber(value, { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

function propertyValueText(value: PineInputValue): string {
  return typeof value === 'number' ? formatPropertyNumber(value) : propOptionLabel(String(value))
}

// The one-line basis every result carries: the capital, size,
// commission and slippage the run actually used, read from the
// result's effective property rows -- including the honest zeros a
// script that declares no costs ran with.
const _propertiesLine = computed<string | undefined>(() => {
  if (!_hasProperties.value) {
    return undefined
  }
  const views = _propertyViews.value
  const capital = propertyByKey(views, 'initial_capital')
  const qtyType = propertyByKey(views, 'default_qty_type')
  const qtyValue = propertyByKey(views, 'default_qty_value')
  const commissionType = propertyByKey(views, 'commission_type')
  const commissionValue = propertyByKey(views, 'commission_value')
  const slippage = propertyByKey(views, 'slippage')
  if (
    capital === undefined ||
    qtyType === undefined ||
    qtyValue === undefined ||
    commissionType === undefined ||
    commissionValue === undefined ||
    slippage === undefined
  ) {
    return undefined
  }
  const qtyAmount = propertyValueText(qtyValue.current)
  const size =
    qtyType.current === 'strategy.percent_of_equity'
      ? `${qtyAmount}${t('tester.properties.qtyPercent')}`
      : qtyType.current === 'strategy.cash'
        ? `${qtyAmount} ${t('tester.properties.qtyCash')}`
        : `${qtyAmount} ${t('tester.properties.qtyFixed')}`
  const commissionAmount = propertyValueText(commissionValue.current)
  const commission =
    commissionType.current === 'commission.percent'
      ? `${commissionAmount}%`
      : commissionType.current === 'commission.cash_per_contract'
        ? `${commissionAmount} ${t('tester.properties.perContract')}`
        : `${commissionAmount} ${t('tester.properties.perOrder')}`
  return t('tester.properties.disclosureLine', {
    capital: propertyValueText(capital.current),
    size,
    commission,
    slippage: `${propertyValueText(slippage.current)} ${t('tester.properties.ticks')}`,
  })
})

const _ratioBasis = computed(() =>
  _metrics.value.ratiosAnnualised ? t('tester.ratioBasisAnnualised') : t('tester.ratioBasisPerBar'),
)

interface MetricCell {
  readonly label: string
  readonly display: string
  /** Plain-language explanation behind the cell's info icon. */
  readonly info: string
  readonly tone?: 'long' | 'short' | undefined
  readonly testid?: string | undefined
  readonly title?: string | undefined
  /** The parenthesised percent companion of `display`, when the
   * metric carries one. It renders on its own line under the value:
   * joined into one string the pair outgrew a phone card and the
   * value was ellipsised mid-number. A metric value is never
   * clipped; only labels may ellipsise, with the full text in
   * their title. */
  readonly subDisplay?: string | undefined
  /** Set on the STERN cell only: its dialog also carries the full
   * formula, because the score is defined nowhere else. */
  readonly formula?: 'stern' | undefined
}

// The score whose explanation is open, if any. The opener is kept so
// closing the dialog hands focus back to the icon that asked, the way
// a reader's place in the grid should survive a detour.
const _infoCell = ref<MetricCell | undefined>(undefined)
const _infoOpener = ref<HTMLElement | undefined>(undefined)
const _infoCloseButton = ref<HTMLButtonElement | undefined>(undefined)

function openInfo(cell: MetricCell, event: MouseEvent): void {
  _infoOpener.value = event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined
  _infoCell.value = cell
  void nextTick(() => {
    _infoCloseButton.value?.focus()
  })
}

function closeInfo(): void {
  _infoCell.value = undefined
  _infoOpener.value?.focus()
  _infoOpener.value = undefined
}

function format(value: number, digits = 2): string {
  return formatNumber(value, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

function money(value: number | undefined): string {
  return value === undefined ? '—' : format(value)
}

function pct(value: number | undefined, digits = 2): string {
  return value === undefined ? '—' : `${format(value, digits)}%`
}

function toneOf(value: number | undefined): 'long' | 'short' | undefined {
  if (value === undefined || value === 0) {
    return undefined
  }
  return value > 0 ? 'long' : 'short'
}

const _cells = computed<readonly MetricCell[]>(() => {
  const m = _metrics.value
  const netSubDisplay = m.netProfitPct === undefined ? undefined : `(${pct(m.netProfitPct)})`
  const drawdownDisplay = m.maxDrawdown === undefined ? '—' : format(-Math.abs(m.maxDrawdown))
  const drawdownSubDisplay =
    m.maxDrawdown === undefined || m.maxDrawdownPct === undefined
      ? undefined
      : `(${pct(-Math.abs(m.maxDrawdownPct))})`
  const fundingCells: MetricCell[] = []
  if (props.symbolId !== undefined) {
    const total = _fundingReport.value?.total ?? undefined
    const settled = _fundingState.value.status === 'ready' && total !== undefined
    fundingCells.push(
      {
        label: t('tester.metrics.funding'),
        display: fundingTotalDisplay(),
        info: t('tester.metricInfo.funding'),
        tone: toneOf(total),
        testid: 'tester-funding',
        title: settled ? t('tester.metrics.fundingIncludedTitle') : undefined,
      },
      {
        label: t('tester.metrics.netProfitInclFunding'),
        display: settled ? format(m.netProfit + (total ?? 0)) : fundingTotalDisplay(),
        info: t('tester.metricInfo.netProfitInclFunding'),
        tone: settled ? toneOf(m.netProfit + (total ?? 0)) : undefined,
        testid: 'tester-net-profit-incl-funding',
      },
    )
  }
  return [
    {
      label: t('tester.metrics.netProfit'),
      display: format(m.netProfit),
      subDisplay: netSubDisplay,
      info: t('tester.metricInfo.netProfit'),
      tone: toneOf(m.netProfit),
      testid: 'tester-net-profit',
    },
    ...fundingCells,
    {
      label: t('tester.metrics.grossProfit'),
      display: money(m.grossProfit),
      info: t('tester.metricInfo.grossProfit'),
      tone: toneOf(m.grossProfit),
    },
    {
      label: t('tester.metrics.grossLoss'),
      display: money(m.grossLoss),
      info: t('tester.metricInfo.grossLoss'),
      tone: toneOf(m.grossLoss),
    },
    {
      label: t('tester.metrics.profitFactor'),
      display: m.profitFactor === undefined ? '—' : format(m.profitFactor),
      info: t('tester.metricInfo.profitFactor'),
    },
    {
      label: t('tester.metrics.maxDrawdown'),
      display: drawdownDisplay,
      subDisplay: drawdownSubDisplay,
      info: t('tester.metricInfo.maxDrawdown'),
      tone: toneOf(-(m.maxDrawdown ?? 0)),
    },
    {
      label: t('tester.metrics.buyAndHoldReturn'),
      display: pct(m.buyAndHoldReturnPct),
      subDisplay: m.buyAndHoldProfit === undefined ? undefined : `(${format(m.buyAndHoldProfit)})`,
      info: t('tester.metricInfo.buyAndHoldReturn'),
      tone: toneOf(m.buyAndHoldReturnPct),
    },
    {
      label: t('tester.metrics.cagr'),
      display: pct(m.cagrPct),
      info: t('tester.metricInfo.cagr'),
      tone: toneOf(m.cagrPct),
      testid: 'tester-cagr',
    },
    {
      label: t('tester.metrics.outperformance'),
      display: pct(m.outperformancePct),
      subDisplay:
        m.outperformanceProfit === undefined ? undefined : `(${format(m.outperformanceProfit)})`,
      info: t('tester.metricInfo.outperformance'),
      tone: toneOf(m.outperformancePct),
      testid: 'tester-outperformance',
    },
    {
      label: t('tester.metrics.totalClosedTrades'),
      display: String(m.totalTrades),
      info: t('tester.metricInfo.totalClosedTrades'),
      testid: 'tester-closed-trades',
    },
    {
      label: t('tester.metrics.percentProfitable'),
      display: pct(m.percentProfitable, 1),
      info: t('tester.metricInfo.percentProfitable'),
    },
    {
      label: t('tester.metrics.winningTrades'),
      display: String(m.winningTrades),
      info: t('tester.metricInfo.winningTrades'),
    },
    {
      label: t('tester.metrics.losingTrades'),
      display: String(m.losingTrades),
      info: t('tester.metricInfo.losingTrades'),
    },
    {
      label: t('tester.metrics.avgTrade'),
      display: money(m.avgTrade),
      info: t('tester.metricInfo.avgTrade'),
      tone: toneOf(m.avgTrade),
    },
    {
      label: t('tester.metrics.avgWinningTrade'),
      display: money(m.avgWinningTrade),
      info: t('tester.metricInfo.avgWinningTrade'),
      tone: toneOf(m.avgWinningTrade),
    },
    {
      label: t('tester.metrics.avgLosingTrade'),
      display: money(m.avgLosingTrade),
      info: t('tester.metricInfo.avgLosingTrade'),
      tone: toneOf(m.avgLosingTrade),
    },
    {
      label: t('tester.metrics.avgWinLossRatio'),
      display: m.avgWinLossRatio === undefined ? '—' : format(m.avgWinLossRatio),
      info: t('tester.metricInfo.avgWinLossRatio'),
    },
    {
      label: t('tester.metrics.largestWinningTrade'),
      display: money(m.largestWinningTrade),
      info: t('tester.metricInfo.largestWinningTrade'),
      tone: toneOf(m.largestWinningTrade),
    },
    {
      label: t('tester.metrics.largestLosingTrade'),
      display: money(m.largestLosingTrade),
      info: t('tester.metricInfo.largestLosingTrade'),
      tone: toneOf(m.largestLosingTrade),
    },
    {
      label: t('tester.metrics.avgBarsInTrade'),
      display: m.avgBarsInTrade === undefined ? '—' : format(m.avgBarsInTrade, 1),
      info: t('tester.metricInfo.avgBarsInTrade'),
    },
    {
      label: t('tester.metrics.avgBarsInWinningTrades'),
      display: m.avgBarsInWinningTrades === undefined ? '—' : format(m.avgBarsInWinningTrades, 1),
      info: t('tester.metricInfo.avgBarsInWinningTrades'),
    },
    {
      label: t('tester.metrics.avgBarsInLosingTrades'),
      display: m.avgBarsInLosingTrades === undefined ? '—' : format(m.avgBarsInLosingTrades, 1),
      info: t('tester.metricInfo.avgBarsInLosingTrades'),
    },
    {
      label: t('tester.metrics.sharpeRatio'),
      display: m.sharpeRatio === undefined ? '—' : format(m.sharpeRatio),
      info: `${t('tester.metricInfo.sharpeRatio')} ${_ratioBasis.value}`,
      title: _ratioBasis.value,
    },
    {
      label: t('tester.metrics.sortinoRatio'),
      display: m.sortinoRatio === undefined ? '—' : format(m.sortinoRatio),
      info: `${t('tester.metricInfo.sortinoRatio')} ${_ratioBasis.value}`,
      title: _ratioBasis.value,
    },
    {
      label: t('tester.metrics.calmarRatio'),
      display: m.calmarRatio === undefined ? '—' : format(m.calmarRatio),
      info: t('tester.metricInfo.calmarRatio'),
      tone: toneOf(m.calmarRatio),
      testid: 'tester-calmar',
    },
    {
      label: t('tester.metrics.sternScore'),
      display: format(m.sternScore, 1),
      info: t('tester.metricInfo.sternScore'),
      testid: 'tester-stern',
      formula: 'stern',
    },
  ]
})

interface SplitValue {
  readonly display: string
  readonly tone?: 'long' | 'short' | undefined
}

interface SplitRow {
  readonly label: string
  readonly all: SplitValue
  readonly long: SplitValue
  readonly short: SplitValue
}

// The long/short split of the trade-based metrics: the grid's
// figures recomputed per side, aggregate column first. The
// equity-curve figures (drawdown, the ratios, CAGR, Buy & Hold)
// stay out — one equity path has no per-side reading.
const _splitRows = computed<readonly SplitRow[]>(() => {
  const m = _metrics.value
  const row = (
    label: string,
    pick: (side: StrategySideMetrics) => number | undefined,
    render: (value: number | undefined) => string,
    toned: boolean,
  ): SplitRow => {
    const value = (side: StrategySideMetrics): SplitValue => {
      const picked = pick(side)
      return { display: render(picked), tone: toned ? toneOf(picked) : undefined }
    }
    return { label, all: value(m), long: value(m.long), short: value(m.short) }
  }
  const moneyRow = (
    label: string,
    pick: (side: StrategySideMetrics) => number | undefined,
  ): SplitRow => row(label, pick, (value) => money(value), true)
  const count = (value: number | undefined): string => String(value ?? 0)
  return [
    moneyRow(t('tester.metrics.netProfit'), (side) => side.netProfit),
    moneyRow(t('tester.metrics.grossProfit'), (side) => side.grossProfit),
    moneyRow(t('tester.metrics.grossLoss'), (side) => side.grossLoss),
    row(
      t('tester.metrics.profitFactor'),
      (side) => side.profitFactor,
      (value) => (value === undefined ? '—' : format(value)),
      false,
    ),
    row(t('tester.metrics.totalClosedTrades'), (side) => side.totalTrades, count, false),
    row(
      t('tester.metrics.percentProfitable'),
      (side) => side.percentProfitable,
      (value) => pct(value, 1),
      false,
    ),
    row(t('tester.metrics.winningTrades'), (side) => side.winningTrades, count, false),
    row(t('tester.metrics.losingTrades'), (side) => side.losingTrades, count, false),
    moneyRow(t('tester.metrics.avgTrade'), (side) => side.avgTrade),
    moneyRow(t('tester.metrics.avgWinningTrade'), (side) => side.avgWinningTrade),
    moneyRow(t('tester.metrics.avgLosingTrade'), (side) => side.avgLosingTrade),
    moneyRow(t('tester.metrics.largestWinningTrade'), (side) => side.largestWinningTrade),
    moneyRow(t('tester.metrics.largestLosingTrade'), (side) => side.largestLosingTrade),
    row(
      t('tester.metrics.avgBarsInTrade'),
      (side) => side.avgBarsInTrade,
      (value) => (value === undefined ? '—' : format(value, 1)),
      false,
    ),
  ]
})

const container = ref<HTMLDivElement | undefined>(undefined)
let _chart: IChartApi | undefined
let _equitySeries: ISeriesApi<'Area'> | undefined
let _resizeObserver: ResizeObserver | undefined

function applyEquity(): void {
  if (!_chart) {
    return
  }
  if (_equitySeries) {
    _chart.removeSeries(_equitySeries)
    _equitySeries = undefined
  }
  // The equity curve is the overview's headline visual, so it gets
  // the filled area treatment the eye reads as a chart, not a trace.
  const chartTheme = chartThemeFor(settings.appTheme)
  const line = _chart.addSeries(AreaSeries, {
    lineColor: chartTheme.crosshair,
    topColor: chartTheme.areaTop,
    bottomColor: chartTheme.areaBottom,
    lineWidth: 1,
    priceLineVisible: false,
    lastValueVisible: true,
    crosshairMarkerVisible: false,
  })
  line.setData(
    _rangedResult.value.equity.map((point) => ({
      time: Math.floor(point.timeMs / 1000) as UTCTimestamp,
      value: point.equity,
    })),
  )
  _equitySeries = line
  _chart.timeScale().fitContent()
}

function destroyEquityChart(): void {
  _resizeObserver?.disconnect()
  _resizeObserver = undefined
  _chart?.remove()
  _chart = undefined
  _equitySeries = undefined
}

// The equity container leaves the DOM with the section (the panel
// swaps it for the tables view), so the chart's lifetime follows the
// DOM instead of the component's.
function syncEquityChart(): void {
  if (!container.value) {
    if (_chart) {
      destroyEquityChart()
    }
    return
  }
  if (_chart) {
    return
  }
  const chartTheme = chartThemeFor(settings.appTheme)
  _chart = createChart(container.value, {
    height: container.value.clientHeight || 240,
    width: container.value.clientWidth,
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
    timeScale: { timeVisible: true, secondsVisible: false },
  })
  applyEquity()
  _resizeObserver = new ResizeObserver((entries) => {
    const entry = entries[0]
    if (entry && _chart) {
      _chart.applyOptions({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      })
      // The equity chart is a read-only report visual: a narrower
      // pane must still show the whole curve, not a slice of it.
      _chart.timeScale().fitContent()
    }
  })
  _resizeObserver.observe(container.value)
}

onMounted(syncEquityChart)

watch(_rangedResult, applyEquity)

// The chart widget is an external system the theme state syncs into:
// applyEquity rebuilds the area series, whose fill colours are the
// theme's, beside the chrome colours applyChartTheme sets.
watch(
  () => settings.appTheme,
  (theme) => {
    if (!_chart) {
      return
    }
    applyChartTheme(_chart, chartThemeFor(theme))
    applyEquity()
  },
)

onUnmounted(destroyEquityChart)
</script>

<template>
  <section
    class="strategy-tester flex min-w-0 flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-3"
    data-testid="strategy-tester"
    :data-density="settings.tableDensity"
  >
    <header class="flex flex-col gap-2">
      <div class="flex items-start gap-2">
        <PhChartLineUp :size="16" aria-hidden="true" class="mt-px shrink-0 text-accent" />
        <!-- The name is the header's one identity line: ONE line,
             truncated with an ellipsis, on a min-width floor. It
             must never wrap per-character: in the compact phone
             header the old break-words name collapsed to a ~1ch
             column next to the range selector and ran down the
             panel's edge (Simon's 2026-12-29 screenshot). The full
             name stays one tap away in the strategy menu and in the
             title tooltip. The name itself is the switch between
             the visible strategies — always the menu button, even
             for a lone strategy, so no separate picker row returns
             and the header never changes shape (Simon, 2026-12-30).
             The plain heading remains only for a tester with no
             strategies at all. -->
        <div
          class="relative min-w-28 flex-1"
          data-testid="tester-strategy-name-wrap"
          @keydown.escape="_strategyMenuOpen = false"
        >
          <h3
            v-if="!_strategyMenu.showMenu"
            class="truncate text-body leading-snug font-semibold"
            data-testid="tester-strategy-name"
            :title="_displayName"
          >
            {{ _displayName }}
          </h3>
          <button
            v-else
            type="button"
            class="-mx-1 flex min-h-8 w-[calc(100%+0.5rem)] items-start gap-1 rounded px-1 py-0.5 text-left outline-none hover:bg-surface-muted focus-visible:ring-1 focus-visible:ring-accent"
            data-testid="tester-strategy-button"
            aria-haspopup="menu"
            :aria-expanded="_strategyMenuOpen"
            :aria-label="t('tester.strategyMenuLabel')"
            :title="t('tester.strategyMenuLabel')"
            @click="toggleStrategyMenu"
          >
            <span
              class="min-w-0 flex-1 truncate text-body leading-snug font-semibold"
              data-testid="tester-strategy-name"
              :title="_displayName"
            >
              {{ _displayName }}
            </span>
            <PhCaretDown :size="12" aria-hidden="true" class="mt-1 shrink-0 text-muted" />
          </button>
          <template v-if="_strategyMenuOpen && _strategyMenu.showMenu">
            <button
              type="button"
              class="fixed inset-0 z-40 h-full w-full cursor-default"
              :aria-label="t('tester.strategyCloseMenu')"
              data-testid="tester-strategy-backdrop"
              @click="_strategyMenuOpen = false"
            />
            <span
              class="absolute top-full left-0 z-50 mt-1 flex w-72 max-w-[calc(100vw-1rem)] flex-col gap-0.5 rounded-md border border-border bg-surface p-1 shadow-lg"
              data-testid="tester-strategy-menu"
              role="menu"
              :aria-label="t('tester.strategyMenuLabel')"
            >
              <button
                v-for="(item, index) in _strategyMenu.items"
                :key="item.key"
                type="button"
                class="flex min-h-8 items-start gap-1.5 rounded px-2 py-1 text-left text-label text-fg outline-none hover:bg-surface-muted focus:bg-surface-muted"
                role="menuitem"
                :data-testid="`tester-strategy-option-${index}`"
                :aria-current="item.isActive ? 'true' : undefined"
                @click="onStrategyFromMenu(item.key)"
              >
                <span class="min-w-0 flex-1 break-words">{{ item.name }}</span>
                <PhCheck
                  v-if="item.isActive"
                  :size="14"
                  aria-hidden="true"
                  class="mt-px shrink-0"
                />
              </button>
            </span>
          </template>
        </div>
        <!-- The controls group is the header's flexible element:
             the icon buttons keep their size and the range button
             absorbs the squeeze by truncating its label. The group
             used to be shrink-0 with an untruncatable label, so the
             header's min-content (~430px) overflowed the phone
             panel (~360px) and left it horizontally scrolled --
             the whole tester rendered shifted left, its name
             clipped to an ellipsis (Simon's 2026-12-30
             screenshot). -->
        <span class="flex min-w-0 items-center gap-1" data-testid="tester-header-controls">
          <button
            v-if="props.scriptSource !== undefined"
            type="button"
            class="flex min-h-8 items-center gap-1 rounded border border-border px-2 py-1 text-[12px] text-muted outline-none focus:border-accent"
            data-testid="tester-wfo-button"
            :aria-label="t('tester.wfo.openButton')"
            :title="t('tester.wfo.openButton')"
            @click="_wfoOpen = !_wfoOpen"
          >
            <PhSteps :size="14" aria-hidden="true" />
            <span class="max-[480px]:hidden">{{ t('tester.wfo.openButton') }}</span>
          </button>
          <button
            v-if="_hasProperties"
            type="button"
            class="flex min-h-8 shrink-0 items-center rounded border border-border px-2 py-1 text-label text-muted outline-none focus:border-accent"
            data-testid="tester-properties-button"
            :aria-label="t('tester.properties.openLabel')"
            :title="t('tester.properties.openLabel')"
            @click="openProperties"
          >
            <PhGearSix :size="14" aria-hidden="true" />
          </button>
          <span
            class="relative min-w-0"
            data-testid="tester-range-control"
            @keydown.escape="_rangeMenuOpen = false"
          >
            <button
              type="button"
              class="flex min-h-8 max-w-full min-w-0 items-center gap-1 rounded border border-border px-2 py-1 text-caption text-fg outline-none focus:border-accent"
              data-testid="tester-range-button"
              aria-haspopup="menu"
              :aria-expanded="_rangeMenuOpen"
              :title="t('tester.range.help')"
              @click="toggleRangeMenu"
            >
              <span class="min-w-0 truncate" data-testid="tester-range-label">{{
                _rangeLabel || t(`tester.range.presets.${_activePreset}`)
              }}</span>
              <PhCaretDown :size="12" aria-hidden="true" class="shrink-0" />
            </button>
            <template v-if="_rangeMenuOpen">
              <button
                type="button"
                class="fixed inset-0 z-40 h-full w-full cursor-default"
                :aria-label="t('tester.range.closeMenu')"
                data-testid="tester-range-backdrop"
                @click="_rangeMenuOpen = false"
              />
              <span
                class="absolute top-full right-0 z-50 mt-1 flex w-44 max-w-[calc(100vw-1rem)] flex-col gap-0.5 rounded-md border border-border bg-surface p-1 shadow-lg"
                data-testid="tester-range-menu"
                role="menu"
                :aria-label="t('tester.range.menuLabel')"
              >
                <button
                  v-for="preset in TESTER_RANGE_PRESETS"
                  :key="preset.id"
                  type="button"
                  class="flex min-h-8 items-center gap-1.5 rounded px-2 py-1 text-left text-label text-fg outline-none hover:bg-surface-muted focus:bg-surface-muted"
                  role="menuitem"
                  :data-testid="`tester-range-${preset.id}`"
                  :aria-current="preset.id === _activePreset ? 'true' : undefined"
                  @click="onPresetFromMenu(preset.id)"
                >
                  <span class="min-w-0 flex-1 truncate">{{
                    t(`tester.range.presets.${preset.id}`)
                  }}</span>
                  <PhCheck v-if="preset.id === _activePreset" :size="14" aria-hidden="true" />
                </button>
              </span>
            </template>
          </span>
          <span class="relative shrink-0" @keydown.escape="_exportMenuOpen = false">
            <!-- The exports live behind the row's overflow menu:
                 the header row itself carries no export button. -->
            <button
              type="button"
              class="flex min-h-8 items-center rounded border border-border px-1.5 py-1 text-label text-muted outline-none focus:border-accent"
              data-testid="tester-export-button"
              aria-haspopup="menu"
              :aria-expanded="_exportMenuOpen"
              :aria-label="t('tester.exportLabel')"
              :title="t('tester.exportLabel')"
              @click="toggleExportMenu"
            >
              <PhDotsThreeVertical :size="16" aria-hidden="true" />
            </button>
            <template v-if="_exportMenuOpen">
              <button
                type="button"
                class="fixed inset-0 z-40 h-full w-full cursor-default"
                :aria-label="t('tester.exportClose')"
                data-testid="tester-export-backdrop"
                @click="_exportMenuOpen = false"
              />
              <span
                class="absolute top-full right-0 z-50 mt-1 flex w-36 max-w-[calc(100vw-1rem)] flex-col gap-0.5 rounded-md border border-border bg-surface p-1 shadow-lg"
                data-testid="tester-export-menu"
                role="menu"
                :aria-label="t('tester.exportLabel')"
              >
                <button
                  type="button"
                  class="flex min-h-8 items-center gap-1.5 rounded px-2 py-1 text-left text-label text-fg outline-none hover:bg-surface-muted focus:bg-surface-muted"
                  role="menuitem"
                  data-testid="tester-export-csv"
                  :aria-label="t('tester.exportCsvLabel')"
                  @click="onExportCsvFromMenu"
                >
                  <PhFileCsv :size="14" aria-hidden="true" />
                  <span class="min-w-0 flex-1 truncate">CSV</span>
                </button>
                <button
                  type="button"
                  class="flex min-h-8 items-center gap-1.5 rounded px-2 py-1 text-left text-label text-fg outline-none hover:bg-surface-muted focus:bg-surface-muted"
                  role="menuitem"
                  data-testid="tester-export-pdf"
                  :aria-label="t('tester.exportPdfLabel')"
                  @click="onExportPdfFromMenu"
                >
                  <PhFilePdf :size="14" aria-hidden="true" />
                  <span class="min-w-0 flex-1 truncate">PDF</span>
                </button>
              </span>
            </template>
          </span>
        </span>
      </div>
      <div v-if="_customOpen" class="flex flex-wrap items-center gap-1">
        <input
          v-model="_customFrom"
          type="date"
          class="rounded border border-border bg-surface-muted px-1.5 py-0.5 text-caption text-fg outline-none focus:border-accent"
          data-testid="tester-range-from"
          :aria-label="t('tester.range.startLabel')"
          @change="commitCustom"
        />
        <span class="text-caption text-muted" aria-hidden="true">–</span>
        <input
          v-model="_customTo"
          type="date"
          class="rounded border border-border bg-surface-muted px-1.5 py-0.5 text-caption text-fg outline-none focus:border-accent"
          data-testid="tester-range-to"
          :aria-label="t('tester.range.endLabel')"
          @change="commitCustom"
        />
        <span
          v-if="_customError"
          class="text-caption text-danger"
          data-testid="tester-range-error"
          role="alert"
        >
          {{ _customError }}
        </span>
      </div>
      <!-- While a range load (or the re-run it feeds) is in flight,
           the numbers below are still the previous run's. The header
           says so out loud: seconds of silence after a range pick
           read as a dead button, which is exactly what a user
           reported. -->
      <div
        v-if="props.loading"
        class="flex items-center gap-1.5"
        role="status"
        data-testid="tester-loading"
      >
        <PhSpinner :size="12" class="animate-spin text-muted" aria-hidden="true" />
        <p class="text-caption text-muted">{{ t('tester.loadingHistory') }}</p>
      </div>
      <!-- The measured span, stated from the run's own history load:
           the tester loads the full history for its range itself, so
           this line names the bars the numbers really cover -- and
           says so when the source holds less than the range asked. -->
      <div v-if="props.coverage" class="flex flex-col gap-0.5">
        <p class="text-caption text-muted" data-testid="tester-coverage">
          {{
            t('tester.coverage.line', {
              from: formatIsoMinute(props.coverage.fromMs),
              to: formatIsoMinute(props.coverage.toMs),
              bars: props.coverage.barCount,
            })
          }}
        </p>
        <p
          v-if="props.coverage.shortfall"
          class="text-caption text-danger"
          data-testid="tester-coverage-shortfall"
          role="note"
        >
          {{ t('tester.coverage.shortfall', { from: formatIsoMinute(props.coverage.fromMs) }) }}
        </p>
      </div>
    </header>
    <WfoPanel
      v-if="_wfoMounted && props.scriptSource !== undefined"
      v-show="_wfoOpen"
      :source="props.scriptSource"
      :symbol="props.symbol ?? props.symbolId ?? ''"
      :timeframe="props.timeframe ?? ''"
      :pine-timeframe="toPineTimeframe(props.timeframe ?? '') ?? ''"
      :candles="_wfoCandles"
      :history-loading="props.loading ?? false"
      :inputs="props.result.inputs"
      :properties-views="props.result.properties"
      :properties-overrides="props.testerProperties"
      :symbol-id="props.symbolId"
      :candle-source="props.marketSource ?? props.source"
      :heading="props.heading ?? props.result.meta?.title"
      :initial-config="props.wfoConfig"
      :stored-summary="props.wfoResultSummary"
      :instance-key="props.instanceKey"
      :current-inputs="props.instanceInputs"
      @config-change="emit('wfoConfigChange', $event)"
      @result-summary="(key, summary) => emit('wfoResultSummaryChange', key, summary)"
      @apply-inputs="(key, request) => emit('wfoApplyInputs', key, request)"
      @preview-inputs="(key, inputs) => emit('wfoPreviewInputs', key, inputs)"
      @close="_wfoOpen = false"
    />
    <!-- On the phone the bottom panel itself is the scroll
         container (it caps at its snap height), so this wrapper
         must not trap a second scroll region inside it; the cap
         below only governs the wider layouts, where the panel is
         in the page flow. -->
    <div
      v-show="!_wfoOpen"
      class="overflow-y-auto max-[768px]:overflow-visible min-[769px]:max-h-[52vh]"
    >
      <div class="flex flex-col gap-1.5 min-[769px]:gap-3">
        <div
          ref="container"
          class="h-[76px] w-full shrink-0 min-[769px]:h-[240px]"
          data-testid="tester-equity"
        />
        <p v-if="_open" class="flex" data-testid="tester-open-position">
          <span
            class="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-caption text-muted"
          >
            {{ t('tester.openPosition') }}
            <strong class="numeric text-fg">
              {{ _open.size > 0 ? t('tester.long') : t('tester.short') }}
              {{ format(Math.abs(_open.size), 4) }} @
              {{ format(_open.avgPrice) }}
            </strong>
            <span v-if="_openPnl !== undefined" data-testid="tester-open-pnl">
              · {{ t('tester.openPnl') }}
              <strong class="numeric" :class="_openPnl >= 0 ? 'text-long' : 'text-short'">
                {{ format(_openPnl) }}
              </strong>
            </span>
          </span>
        </p>
        <dl
          class="grid grid-cols-3 gap-1.5 min-[769px]:grid-cols-4 min-[769px]:gap-2 min-[1200px]:grid-cols-5"
        >
          <div
            v-for="cell in _cells"
            :key="cell.label"
            class="flex min-w-0 flex-col gap-0.5 rounded border border-border px-2 py-1.5 min-[769px]:py-1"
          >
            <dt class="flex items-center gap-1 text-caption text-muted">
              <span class="truncate" :title="cell.title ?? cell.label">{{ cell.label }}</span>
              <button
                type="button"
                class="shrink-0 rounded-full p-0.5 text-muted outline-none hover:text-fg focus-visible:ring-1 focus-visible:ring-accent"
                data-testid="tester-metric-info"
                :aria-label="t('tester.metricInfo.openLabel', { label: cell.label })"
                @click="openInfo(cell, $event)"
              >
                <PhInfo :size="12" aria-hidden="true" />
              </button>
            </dt>
            <dd
              class="numeric text-label font-semibold min-[769px]:text-body"
              :class="
                cell.tone === 'long'
                  ? 'text-long'
                  : cell.tone === 'short'
                    ? 'text-short'
                    : undefined
              "
              :data-testid="cell.testid"
              :title="cell.title"
            >
              <span class="block wrap-anywhere">{{ cell.display }}</span>
              <span
                v-if="cell.subDisplay !== undefined"
                class="block text-caption font-medium wrap-anywhere min-[769px]:text-label"
                data-testid="tester-metric-subvalue"
                >{{ cell.subDisplay }}</span
              >
            </dd>
          </div>
        </dl>
        <div v-if="_trades.length > 0" class="flex flex-col gap-1" data-testid="tester-side-split">
          <h4 class="flex items-center gap-1 text-label font-semibold">
            <PhSteps :size="14" aria-hidden="true" />
            {{ t('tester.split.title') }}
          </h4>
          <div class="min-w-0 overflow-x-auto">
            <table class="w-full min-w-[420px] text-left text-label">
              <thead>
                <tr class="text-muted">
                  <th class="py-0.5 pr-2 font-medium">{{ t('tester.split.metric') }}</th>
                  <th class="py-0.5 pr-2 font-medium">{{ t('tester.split.all') }}</th>
                  <th class="py-0.5 pr-2 font-medium">{{ t('tester.long') }}</th>
                  <th class="py-0.5 font-medium">{{ t('tester.short') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="splitRow in _splitRows"
                  :key="splitRow.label"
                  class="border-t border-border"
                >
                  <td class="py-0.5 pr-2 text-muted">{{ splitRow.label }}</td>
                  <td
                    v-for="(value, sideIndex) in [splitRow.all, splitRow.long, splitRow.short]"
                    :key="sideIndex"
                    class="numeric py-0.5"
                    :class="[
                      value.tone === 'long'
                        ? 'text-long'
                        : value.tone === 'short'
                          ? 'text-short'
                          : undefined,
                      sideIndex < 2 ? 'pr-2' : undefined,
                    ]"
                  >
                    {{ value.display }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <div v-if="_trades.length > 0" class="flex flex-col gap-1" data-testid="tester-monte-carlo">
          <h4 class="flex items-center gap-1 text-label font-semibold">
            <PhShuffle :size="14" aria-hidden="true" />
            {{ t('tester.monteCarlo.title') }}
          </h4>
          <div class="flex flex-wrap items-center gap-2">
            <span class="flex items-center gap-1 text-[12px] text-muted">
              {{ t('tester.monteCarlo.methodLabel') }}
              <FieldHelp
                field="monte_carlo_method"
                :label="t('tester.monteCarlo.methodLabel')"
                :text="t('tester.monteCarlo.methodHelp')"
              />
            </span>
            <div class="flex overflow-hidden rounded-md border border-border" role="group">
              <button
                type="button"
                class="h-8 px-2 text-[13px]"
                :class="
                  _mcMethod === 'permutation'
                    ? 'bg-surface-muted font-semibold text-fg'
                    : 'text-muted hover:text-fg'
                "
                data-testid="tester-mc-method-permutation"
                @click="_mcMethod = 'permutation'"
              >
                {{ t('tester.monteCarlo.method.permutation') }}
              </button>
              <button
                type="button"
                class="h-8 px-2 text-[13px]"
                :class="
                  _mcMethod === 'bootstrap'
                    ? 'bg-surface-muted font-semibold text-fg'
                    : 'text-muted hover:text-fg'
                "
                data-testid="tester-mc-method-bootstrap"
                @click="_mcMethod = 'bootstrap'"
              >
                {{ t('tester.monteCarlo.method.bootstrap') }}
              </button>
            </div>
            <label class="flex items-center gap-1 text-[12px] text-muted">
              {{ t('tester.monteCarlo.pathsLabel') }}
              <select
                v-model.number="_mcPaths"
                class="h-8 rounded-md border border-border bg-surface-muted px-1.5 text-[13px] text-fg"
                data-testid="tester-mc-paths"
              >
                <option :value="200">200</option>
                <option :value="1000">1,000</option>
                <option :value="5000">5,000</option>
              </select>
            </label>
            <label class="flex items-center gap-1 text-[12px] text-muted">
              {{ t('tester.monteCarlo.ruinLabel') }}
              <select
                v-model.number="_mcRuinPct"
                class="h-8 rounded-md border border-border bg-surface-muted px-1.5 text-[13px] text-fg"
                data-testid="tester-mc-ruin-pct"
              >
                <option v-for="option in [10, 25, 50]" :key="option" :value="option">
                  {{ t('tester.monteCarlo.ruinOption', { pct: option }) }}
                </option>
              </select>
            </label>
            <button
              type="button"
              class="h-8 rounded-md border border-border bg-surface-muted px-2.5 text-[13px] font-semibold text-fg disabled:opacity-50"
              :disabled="_trades.length < MC_MIN_TRADES"
              data-testid="tester-mc-run"
              @click="runMonteCarloNow(false)"
            >
              {{ t('tester.monteCarlo.runButton') }}
            </button>
            <button
              v-if="_mcResult !== undefined"
              type="button"
              class="h-8 rounded-md border border-border px-2.5 text-[13px] text-muted hover:text-fg"
              data-testid="tester-mc-reshuffle"
              @click="runMonteCarloNow(true)"
            >
              {{ t('tester.monteCarlo.reshuffleButton') }}
            </button>
          </div>
          <p
            v-if="_trades.length < MC_MIN_TRADES"
            class="text-caption text-muted"
            data-testid="tester-mc-too-few"
          >
            {{ t('tester.monteCarlo.tooFewTrades', { min: MC_MIN_TRADES, count: _trades.length }) }}
          </p>
          <p v-else-if="_mcBlocked" class="text-caption text-muted" data-testid="tester-mc-blocked">
            {{ t('tester.monteCarlo.blockedNote') }}
          </p>
          <template v-if="_mcResult !== undefined">
            <MonteCarloFanChart
              :bands="_mcResult.bands"
              :recorded-path="_mcResult.recordedPath"
              :ruin-floor="_mcRuinFloor"
              :ruin-label="t('tester.monteCarlo.ruinLineLabel')"
              :chart-label="t('tester.monteCarlo.fanLabel')"
            />
            <dl class="grid grid-cols-3 gap-1.5 min-[769px]:grid-cols-4 min-[769px]:gap-2">
              <div
                v-for="cell in _mcCells"
                :key="cell.label"
                class="flex min-w-0 flex-col gap-0.5 rounded border border-border px-2 py-1.5 min-[769px]:py-1"
              >
                <dt class="truncate text-caption text-muted" :title="cell.label">
                  {{ cell.label }}
                </dt>
                <dd
                  class="numeric text-label font-semibold min-[769px]:text-body"
                  :data-testid="cell.testid"
                >
                  <span class="block wrap-anywhere">{{ cell.display }}</span>
                  <span
                    v-if="cell.subDisplay !== undefined"
                    class="block text-caption font-medium wrap-anywhere min-[769px]:text-label"
                    data-testid="tester-mc-subvalue"
                    >{{ cell.subDisplay }}</span
                  >
                </dd>
              </div>
            </dl>
            <p class="text-caption text-muted" data-testid="tester-mc-seed">
              {{
                t('tester.monteCarlo.seedLine', {
                  paths: _mcResult.paths,
                  seed: _mcResult.seed,
                })
              }}
              ·
              {{ t('tester.monteCarlo.ruinDefinition', { pct: _mcResult.ruinDrawdownPct }) }}
            </p>
          </template>
          <p class="text-caption text-muted">{{ t('tester.monteCarlo.note') }}</p>
        </div>
        <div class="flex flex-col gap-1">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h4 class="flex items-center gap-1 text-label font-semibold">
              <PhListBullets :size="14" aria-hidden="true" />
              {{ t('tester.tradesTab') }}
            </h4>
            <DensityToggle />
          </div>
          <div class="min-w-0 overflow-x-auto">
            <table class="w-full min-w-[900px] text-left text-label">
              <thead>
                <tr class="text-muted">
                  <th class="py-0.5 pr-2 font-medium">{{ t('tester.trades.number') }}</th>
                  <th class="py-0.5 pr-2 font-medium">{{ t('tester.trades.entry') }}</th>
                  <th class="py-0.5 pr-2 font-medium">{{ t('tester.trades.side') }}</th>
                  <th class="py-0.5 pr-2 font-medium">{{ t('tester.trades.signal') }}</th>
                  <th class="py-0.5 pr-2 font-medium">{{ t('tester.trades.entryPrice') }}</th>
                  <th class="py-0.5 pr-2 font-medium">{{ t('tester.trades.exit') }}</th>
                  <th class="py-0.5 pr-2 font-medium">{{ t('tester.trades.exitPrice') }}</th>
                  <th class="py-0.5 pr-2 font-medium">{{ t('tester.trades.qty') }}</th>
                  <th class="py-0.5 pr-2 font-medium">{{ t('tester.trades.pnl') }}</th>
                  <th class="py-0.5 pr-2 font-medium">{{ t('tester.trades.returnPct') }}</th>
                  <th class="py-0.5 pr-2 font-medium">{{ t('tester.trades.cumulativePnl') }}</th>
                  <th class="py-0.5 pr-2 font-medium">{{ t('tester.trades.duration') }}</th>
                  <th class="py-0.5 pr-2 font-medium" :title="t('tester.trades.excursionNote')">
                    {{ t('tester.trades.mae') }}
                  </th>
                  <th class="py-0.5 pr-2 font-medium" :title="t('tester.trades.excursionNote')">
                    {{ t('tester.trades.mfe') }}
                  </th>
                  <th v-if="props.symbolId !== undefined" class="py-0.5 font-medium">
                    {{ t('tester.trades.funding') }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="trade in _shownTrades"
                  :key="tradeRowKey(trade)"
                  class="cursor-pointer border-t border-border outline-none hover:bg-surface-muted focus-visible:bg-surface-muted"
                  :class="{ 'bg-surface-muted': _selectedTradeKey === tradeRowKey(trade) }"
                  :title="t('tester.trades.showOnChart')"
                  tabindex="0"
                  data-testid="tester-trade-row"
                  :data-selected="_selectedTradeKey === tradeRowKey(trade) ? 'true' : undefined"
                  @click="onTradeSelect(trade)"
                  @keydown.enter.prevent="onTradeSelect(trade)"
                  @keydown.space.prevent="onTradeSelect(trade)"
                >
                  <td class="numeric py-0.5 pr-2 text-muted">{{ _tradeNumbers.get(trade) }}</td>
                  <td class="numeric py-0.5 pr-2">{{ formatIsoMinute(trade.entryTimeMs) }}</td>
                  <td
                    class="py-0.5 pr-2"
                    :class="trade.direction === 'long' ? 'text-long' : 'text-short'"
                  >
                    {{ trade.direction === 'long' ? t('tester.long') : t('tester.short') }}
                  </td>
                  <td class="py-0.5 pr-2 text-muted">
                    {{ trade.entryId ?? trade.exitId ?? '—' }}
                  </td>
                  <td class="numeric py-0.5 pr-2">{{ format(trade.entryPrice) }}</td>
                  <td class="numeric py-0.5 pr-2">{{ formatIsoMinute(trade.exitTimeMs) }}</td>
                  <td class="numeric py-0.5 pr-2">{{ format(trade.exitPrice) }}</td>
                  <td class="numeric py-0.5 pr-2">{{ format(trade.qty, 4) }}</td>
                  <td
                    class="numeric py-0.5 pr-2"
                    :class="trade.pnl >= 0 ? 'text-long' : 'text-short'"
                  >
                    {{ format(trade.pnl) }}
                  </td>
                  <td
                    class="numeric py-0.5 pr-2"
                    :class="trade.pnl >= 0 ? 'text-long' : 'text-short'"
                  >
                    {{ pct(tradeReturnPct(trade)) }}
                  </td>
                  <td
                    class="numeric py-0.5 pr-2"
                    :class="(_cumulativePnl.get(trade) ?? 0) >= 0 ? 'text-long' : 'text-short'"
                  >
                    {{ format(_cumulativePnl.get(trade) ?? trade.pnl) }}
                  </td>
                  <td class="numeric py-0.5 pr-2">{{ tradeDuration(trade) }}</td>
                  <td
                    class="numeric py-0.5 pr-2"
                    :class="(_excursions.get(trade)?.mae ?? 0) < 0 ? 'text-short' : undefined"
                  >
                    {{ tradeMaeDisplay(trade) }}
                  </td>
                  <td
                    class="numeric py-0.5 pr-2"
                    :class="(_excursions.get(trade)?.mfe ?? 0) > 0 ? 'text-long' : undefined"
                  >
                    {{ tradeMfeDisplay(trade) }}
                  </td>
                  <td
                    v-if="props.symbolId !== undefined"
                    class="numeric py-0.5"
                    :class="tradeFundingClass(trade)"
                  >
                    {{ tradeFundingDisplay(trade) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="_trades.length > MAX_TRADE_ROWS" class="pt-1 text-caption text-muted">
            {{ t('tester.trades.showingLast', { max: MAX_TRADE_ROWS, total: _trades.length }) }}
          </p>
          <p v-if="_trades.length > 0" class="pt-1 text-caption text-muted">
            {{ t('tester.trades.excursionNote') }}
          </p>
          <p v-if="_trades.length === 0" class="text-label text-muted">
            {{ t('tester.trades.noTrades') }}
          </p>
        </div>
      </div>
    </div>
    <div
      class="flex items-center gap-1 text-label text-muted"
      data-testid="tester-closed-candles-note"
    >
      <button
        type="button"
        class="shrink-0 rounded-full p-0.5 text-muted outline-none hover:text-fg focus-visible:ring-1 focus-visible:ring-accent"
        data-testid="tester-closed-candles-info"
        :aria-label="t('tester.closedCandlesAbout')"
        @click="openDisclosure"
      >
        <PhInfo :size="12" aria-hidden="true" />
      </button>
      <span class="min-w-0">
        {{ t('tester.closedCandlesShort')
        }}<span v-if="_propertiesLine" data-testid="tester-properties-line">
          · {{ _propertiesLine }}</span
        >
      </span>
    </div>
    <section
      v-if="_infoCell"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
      role="dialog"
      aria-modal="true"
      data-testid="tester-metric-info-dialog"
      :aria-label="_infoCell.label"
      @click.self="closeInfo"
      @keydown.escape="closeInfo"
    >
      <div
        :class="[
          'flex w-full flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-lg',
          _infoCell.formula === 'stern' ? 'max-h-[85vh] max-w-lg overflow-y-auto' : 'max-w-sm',
        ]"
      >
        <div class="flex items-center gap-2">
          <PhInfo :size="16" aria-hidden="true" class="shrink-0 text-accent" />
          <h4 class="min-w-0 flex-1 truncate text-body font-semibold">
            {{ _infoCell.label }}
            <span class="numeric text-muted"
              >{{ _infoCell.display
              }}<template v-if="_infoCell.subDisplay !== undefined">
                {{ _infoCell.subDisplay }}</template
              ></span
            >
          </h4>
          <button
            ref="_infoCloseButton"
            type="button"
            class="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded border border-border px-1.5 py-1 text-label text-muted outline-none focus:border-accent"
            data-testid="tester-metric-info-close"
            :aria-label="t('tester.metricInfo.close')"
            @click="closeInfo"
          >
            <PhX :size="14" aria-hidden="true" />
          </button>
        </div>
        <p class="text-body leading-relaxed text-muted">{{ _infoCell.info }}</p>
        <SternFormula v-if="_infoCell.formula === 'stern'" />
      </div>
    </section>
    <section
      v-if="_disclosureOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
      role="dialog"
      aria-modal="true"
      data-testid="tester-execution-info-dialog"
      :aria-label="t('tester.closedCandlesTitle')"
      @click.self="closeDisclosure"
      @keydown.escape="closeDisclosure"
    >
      <div
        class="flex w-full max-w-sm flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-lg"
      >
        <div class="flex items-center gap-2">
          <PhInfo :size="16" aria-hidden="true" class="shrink-0 text-accent" />
          <h4 class="min-w-0 flex-1 truncate text-body font-semibold">
            {{ t('tester.closedCandlesTitle') }}
          </h4>
          <button
            ref="_disclosureCloseButton"
            type="button"
            class="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded border border-border px-1.5 py-1 text-label text-muted outline-none focus:border-accent"
            data-testid="tester-execution-info-close"
            :aria-label="t('tester.closedCandlesClose')"
            @click="closeDisclosure"
          >
            <PhX :size="14" aria-hidden="true" />
          </button>
        </div>
        <p class="text-body leading-relaxed text-muted">
          {{ t('tester.closedCandlesNote') }}
        </p>
        <p class="text-body leading-relaxed text-muted">
          {{ t('tester.engineNote') }}
        </p>
        <p
          v-if="_propertiesLine"
          class="text-body leading-relaxed text-muted"
          data-testid="tester-properties-note"
        >
          {{ t('tester.properties.disclosureNote', { line: _propertiesLine }) }}
        </p>
        <p v-if="_hasProperties" class="text-body leading-relaxed text-muted">
          {{ t('tester.properties.fundingNote') }}
        </p>
      </div>
    </section>
    <section
      v-if="_propertiesOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
      role="dialog"
      aria-modal="true"
      data-testid="tester-properties-dialog"
      :aria-label="t('tester.properties.title')"
      @click.self="closeProperties"
      @keydown.escape="closeProperties"
    >
      <div
        class="flex max-h-[85dvh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-lg"
      >
        <div class="flex items-center gap-2">
          <PhGearSix :size="16" aria-hidden="true" class="shrink-0 text-accent" />
          <h4 class="min-w-0 flex-1 truncate text-body font-semibold">
            {{ t('tester.properties.title') }}
          </h4>
          <button
            ref="_propertiesCloseButton"
            type="button"
            class="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded border border-border px-1.5 py-1 text-label text-muted outline-none focus:border-accent"
            data-testid="tester-properties-close"
            :aria-label="t('tester.properties.close')"
            @click="closeProperties"
          >
            <PhX :size="14" aria-hidden="true" />
          </button>
        </div>
        <div v-for="group in _propGroups" :key="group.id" class="flex flex-col gap-2">
          <h5 v-if="group.id !== ''" class="text-caption font-semibold tracking-label text-muted">
            {{ propGroupLabel(group.id) }}
          </h5>
          <div v-for="view in group.views" :key="view.key" class="flex flex-col gap-0.5">
            <label
              class="flex items-center gap-1 text-label text-muted"
              :for="`tester-prop-${view.key}`"
            >
              <span class="min-w-0 flex-1 truncate">{{ propLabel(view) }}</span>
              <button
                v-if="propChanged(view)"
                type="button"
                class="shrink-0 rounded px-1 py-0.5 text-caption text-accent outline-none hover:bg-surface-muted focus-visible:ring-1 focus-visible:ring-accent"
                data-testid="tester-properties-reset-row"
                :aria-label="t('tester.properties.resetRow', { label: propLabel(view) })"
                @click="resetPropRow(view.key)"
              >
                {{ t('tester.properties.resetRowShort') }}
              </button>
            </label>
            <span class="flex items-center gap-1.5">
              <select
                v-if="view.options !== undefined"
                :id="`tester-prop-${view.key}`"
                class="min-h-8 min-w-0 flex-1 rounded border border-border bg-surface-muted px-1.5 py-1 text-label text-fg outline-none focus:border-accent"
                :data-testid="`tester-prop-${view.key}`"
                :value="_propDraft[view.key]"
                @change="setPropDraft(view.key, ($event.target as HTMLSelectElement).value)"
              >
                <option v-for="option in view.options" :key="option" :value="option">
                  {{ propOptionLabel(option) }}
                </option>
              </select>
              <input
                v-else
                :id="`tester-prop-${view.key}`"
                type="number"
                inputmode="decimal"
                class="numeric min-h-8 min-w-0 flex-1 rounded border border-border bg-surface-muted px-1.5 py-1 text-label text-fg outline-none focus:border-accent"
                :data-testid="`tester-prop-${view.key}`"
                :step="propStep(view)"
                :value="_propDraft[view.key]"
                @input="setPropDraft(view.key, ($event.target as HTMLInputElement).value)"
              />
              <span v-if="propUnit(view)" class="shrink-0 text-caption text-muted">
                {{ propUnit(view) }}
              </span>
            </span>
            <span
              v-if="propErrorText(view.key)"
              class="text-caption text-danger"
              role="alert"
              :data-testid="`tester-prop-error-${view.key}`"
            >
              {{ propErrorText(view.key) }}
            </span>
            <span v-else-if="propChanged(view)" class="text-caption text-muted">
              {{ t('tester.properties.declaredHint', { value: propertyValueText(view.declared) }) }}
            </span>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="min-h-8 rounded border border-border px-2 py-1 text-label whitespace-nowrap text-muted outline-none focus:border-accent"
            data-testid="tester-properties-reset-all"
            @click="resetAllProps"
          >
            {{ t('tester.properties.resetAll') }}
          </button>
          <span class="flex-1" />
          <button
            type="button"
            class="min-h-8 rounded border border-border px-2 py-1 text-label whitespace-nowrap text-muted outline-none focus:border-accent"
            data-testid="tester-properties-cancel"
            @click="closeProperties"
          >
            {{ t('tester.properties.cancel') }}
          </button>
          <button
            type="button"
            class="min-h-8 rounded border border-accent px-2 py-1 text-label font-semibold whitespace-nowrap text-fg outline-none focus:border-accent disabled:opacity-45"
            data-testid="tester-properties-apply"
            :disabled="!_propValid"
            @click="applyPropDialog"
          >
            {{ t('tester.properties.apply') }}
          </button>
        </div>
      </div>
    </section>
  </section>
</template>

<style scoped>
@media (max-width: 768px) {
  /* The phone panel is height-capped by the bottom sheet, so the
     tester's own chrome shrinks to the tight end of the spacing
     scale: the room goes to the equity curve and the metrics, not
     to padding around them. The equity plot is shorter here for
     the same reason (its height lives in the template): at sheet
     height the fold is the scarce resource, and a report curve
     stays readable well below the desktop plot's height. */
  .strategy-tester {
    gap: 4px;
    padding: 6px;
  }
}
</style>
