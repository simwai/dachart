<script setup lang="ts">
import { PhArrowLeft, PhFileCsv, PhPlay, PhSteps, PhTrash, PhX } from '@phosphor-icons/vue'
import {
  AreaSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { fundingHistoryResponseSchema, type FundingRatePoint } from '@dachart/shared/api-types.js'
import type { CandleSource } from '@dachart/shared/candle-schemas.js'
import { type FundingRange } from '@dachart/shared/funding-range.js'
import type { PineInputValue } from '@dachart/shared/pine.js'
import { type PineCandle } from '@dachart/shared/pine-candle.js'
import { type PineInputView } from '@dachart/shared/pine-input-view.js'
import { type PinePropertyView } from '@dachart/shared/pine-property-view.js'
import {
  isTesterPropertyKey,
  toPropertyOverrideRecord,
  type TesterProperties,
} from '@dachart/shared/tester-properties.js'
import {
  auditSpace,
  buildFolds,
  classifyInputView,
  isPresentationInput,
  largestDimension,
  sourceUsesRandomness,
  WFO_DEFAULT_SEARCH_BUDGET,
  WFO_DEFAULT_SEARCH_SEED,
  WFO_HARD_EVALUATION_LIMIT,
  WFO_MAX_VALUES_PER_DIMENSION,
  winnerDistribution,
  type WfoCadence,
  type WfoConfig,
  type WfoDimension,
  type WfoPreset,
  type WfoResultSummary,
  type WfoScoreKind,
  type WfoSearch,
  type WfoValidation,
} from '@dachart/shared/wfo.js'
import { axesForPreset, presetForAxes, resolveWfoAxes } from '@dachart/shared/wfo-axes-helpers.js'
import { auditSearchSpace } from '@dachart/shared/wfo-search-audit.js'
import { type WfoRunRecord } from '@dachart/shared/wfo-run-record.js'
import { type WfoScoredCandidate } from '@dachart/shared/wfo-scored-candidate.js'
import { ANALYTICS_EVENT, trackAnalyticsEvent } from '../analytics'
import { getJson } from '../api/http-client'
import { CHART_THEME } from '../utils/chart/chart-theme'
import { formatNumber } from '../i18n'
import { formatIsoMinute } from '../utils/format/time-format'
import { downloadTesterExport, testerExportFilename } from '../pine/tester-export'
import {
  coarsenWfoDraft,
  fitDraftsToBudget,
  numericInputDefault,
  restoreWfoDraft,
  wfoDimensionsFromDrafts,
  wfoDraftValues,
} from '../pine/wfo-draft'
import { type WfoDimDraft } from '../pine/wfo-dim-draft.js'
import { type WfoFitAdjustment } from '../pine/wfo-fit-adjustment.js'
import { buildWfoCsv, formatWfoValue, wfoDisclosureLines } from '../pine/wfo-export'
import { WfoPool, wfoPoolSize } from '../pine/wfo-pool'
import { acquireWfoJob, releaseWfoJob, type WfoActiveJob } from '../pine/wfo-active-jobs'
import {
  applyTargetForRecord,
  hasCustomInputValues,
  hasCustomOverrides,
  liveBestUpdate,
  type WfoApplyRequest,
} from '../pine/wfo-apply'
import { type WfoRunHooks } from '../pine/wfo-run-hooks.js'
import {
  attachWfoFunding,
  runBooleanPair,
  runSingleWindow,
  runWalkForward,
} from '../pine/wfo-runner'
import { type WfoProgress } from '../pine/wfo-progress.js'
import { type WfoRunContext } from '../pine/wfo-run-context.js'
import { deleteWfoResult, listWfoResults, loadWfoResult, saveWfoResult } from '../pine/wfo-store'
import { useAuthStore } from '../stores/auth-store'

interface Props {
  /** The strategy's script source; every candidate run executes it. */
  source: string
  symbol: string
  /** App timeframe spelling ("1h", "1d", ...). */
  timeframe: string
  /** Pine timeframe spelling ("60", "D", ...). */
  pineTimeframe: string
  /** The data window's bars (the tester range, already resolved). */
  candles: readonly PineCandle[]
  /** The probe run's input catalogue: the space is built from it. */
  inputs: readonly PineInputView[]
  /** The run's effective property rows; WFO never varies them. */
  propertiesViews: readonly PinePropertyView[]
  propertiesOverrides?: TesterProperties | undefined
  symbolId?: string | undefined
  candleSource?: CandleSource | undefined
  heading?: string | undefined
  initialConfig?: WfoConfig | undefined
  storedSummary?: WfoResultSummary | undefined
  /**
   * The tester entry key of the script instance this panel
   * optimises (pane + instance). It names the instance for the
   * one-job-per-instance rule and for the apply/preview emits —
   * the chart view owns the instance, this panel only names it.
   * Absent (a standalone tester entry) the panel runs as before,
   * with nothing to apply to and no job to claim.
   */
  instanceKey?: string | undefined
  /**
   * The instance's stored input overrides (what it actually runs
   * with). A result's input views report their current values as
   * the declared defaults even for overridden runs, so the
   * pre-run overwrite warning reads these, not the views.
   */
  currentInputs?: Readonly<Record<string, PineInputValue>> | undefined
}

const props = defineProps<Props>()

const emit = defineEmits<{
  configChange: [config: WfoConfig]
  resultSummary: [summary: WfoResultSummary]
  applyInputs: [request: WfoApplyRequest]
  previewInputs: [inputs: Readonly<Record<string, PineInputValue>>]
  close: []
}>()

const { t } = useI18n()
const auth = useAuthStore()

function format(value: number, digits = 2): string {
  return formatNumber(value, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

function formatNullable(value: number | null | undefined, digits = 2): string {
  return value === null || value === undefined
    ? t('tester.wfo.notAvailable')
    : format(value, digits)
}

function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  return minutes > 0 ? `${minutes}:${String(seconds % 60).padStart(2, '0')}` : `${seconds}s`
}

// ---------------------------------------------------------------------------
// Space draft: dimensions are edited as ranges, stored as value lists

interface CatDraft {
  readonly input: PineInputView
  value: PineInputValue
}

interface BoolDraft {
  readonly input: PineInputView
  pair: { onScore: number; offScore: number; delta: number } | undefined
  pairFailed: boolean
  testing: boolean
}

const _cadence = ref<WfoCadence>(props.initialConfig?.cadence ?? 'month')
const _minTrainMonths = ref<number>(props.initialConfig?.minTrainMonths ?? 6)
const _score = ref<WfoScoreKind>(props.initialConfig?.score ?? 'stern')
const _gate = ref<boolean>(props.initialConfig?.gate ?? true)

/**
 * The two run axes. A stored config reopens on the axes it ran
 * with (resolveWfoAxes states the pre-axes reading); a fresh panel
 * opens on the house standard, walk-forward + Bayesian. The
 * preset is never state of its own — it is derived from the axes,
 * so touching either selector lands on "custom" by construction.
 */
const _initialAxes =
  props.initialConfig === undefined ? undefined : resolveWfoAxes(props.initialConfig)
const _validation = ref<WfoValidation>(_initialAxes?.validation ?? 'walk-forward')
const _search = ref<WfoSearch>(_initialAxes?.search ?? 'bayesian')
const _budget = ref<number>(_initialAxes?.budget ?? WFO_DEFAULT_SEARCH_BUDGET)
const _seed = ref<number>(_initialAxes?.seed ?? WFO_DEFAULT_SEARCH_SEED)
const _preset = computed<WfoPreset>(() => presetForAxes(_validation.value, _search.value))

function applyPreset(preset: WfoPreset): void {
  const axes = axesForPreset(preset)
  if (axes === undefined) {
    return
  }
  _validation.value = axes.validation
  _search.value = axes.search
}

function validationLabel(validation: WfoValidation): string {
  return validation === 'single-window'
    ? t('tester.wfo.validationSingle')
    : t('tester.wfo.validationWalkForward')
}

function searchLabel(search: WfoSearch): string {
  return search === 'bayesian'
    ? t('tester.wfo.searchBayesian')
    : search === 'random'
      ? t('tester.wfo.searchRandom')
      : t('tester.wfo.searchGrid')
}

function presetLabel(preset: WfoPreset): string {
  return preset === 'quick'
    ? t('tester.wfo.presetQuick')
    : preset === 'walk-forward-validation'
      ? t('tester.wfo.presetWalkForward')
      : t('tester.wfo.presetCustom')
}

/** The tag line a stored run carries: preset, both axes, and the
 * exhaustive label when a sampled space was enumerated whole. */
function storedTags(record: WfoRunRecord): string {
  const axes = resolveWfoAxes(record.config)
  const tags = [
    presetLabel(axes.preset),
    validationLabel(axes.validation),
    searchLabel(axes.search),
  ]
  if (record.exhaustive) {
    tags.push(t('tester.wfo.exhaustiveTag'))
  }
  return tags.join(' · ')
}

/**
 * The proposed drafts, fitted to the evaluation budget before the
 * panel ever shows them: a default space the device cannot run is
 * not a proposal, it is a dead end with a Start button. The fit runs
 * only on a fresh proposal — a stored config's dimensions reopen
 * verbatim (see restoreWfoDraft) and are never silently re-measured.
 * Presentation inputs are screened out before any of this: they are
 * held fixed, not optimised.
 */
const _proposalDrafts = props.inputs
  .filter((input) => {
    const kind = classifyInputView(input)
    return (kind === 'int' || kind === 'float') && !isPresentationInput(input)
  })
  .map((input) =>
    restoreWfoDraft(
      input,
      props.initialConfig?.dimensions.find((d) => d.inputId === input.id),
      props.initialConfig !== undefined,
    ),
  )

const _initialFoldBuild = buildFolds(props.candles, _cadence.value, _minTrainMonths.value)
const _autoFit = ref<readonly WfoFitAdjustment[]>(
  props.initialConfig === undefined && _initialFoldBuild.status === 'ok'
    ? fitDraftsToBudget(_proposalDrafts, _initialFoldBuild.folds.length)
    : [],
)

const _dimDrafts = ref<WfoDimDraft[]>(_proposalDrafts)

const _catDrafts = ref<CatDraft[]>(
  props.inputs
    .filter((input) => classifyInputView(input) === 'categorical')
    .map((input) => ({
      input,
      value:
        props.initialConfig?.fixedInputs.find((fixed) => fixed.id === input.id)?.value ??
        input.currentValue,
    })),
)

const _boolDrafts = ref<BoolDraft[]>(
  props.inputs
    .filter((input) => classifyInputView(input) === 'bool')
    .map((input) => {
      const pair = props.initialConfig?.booleanPrePass.find((entry) => entry.id === input.id)
      return { input, pair, pairFailed: false, testing: false }
    }),
)

const _fixedInputs = computed(() =>
  props.inputs.filter((input) => classifyInputView(input) === 'fixed'),
)

/** Numeric inputs the presentation screen held out of the space. */
const _presentationInputs = computed(() =>
  props.inputs.filter((input) => {
    const kind = classifyInputView(input)
    return (kind === 'int' || kind === 'float') && isPresentationInput(input)
  }),
)

/** The "not in the space" list: fixed inputs, with presentation
 * settings flagged as what they are instead of reading as
 * parameters the space forgot. */
const _notInSpace = computed(() => [
  ..._fixedInputs.value.map((input) => ({ input, presentation: false })),
  ..._presentationInputs.value.map((input) => ({ input, presentation: true })),
])

function titleOf(inputId: string): string {
  return props.inputs.find((input) => input.id === inputId)?.title ?? inputId
}

const _baseInputs = computed<Record<string, PineInputValue>>(() => {
  const base: Record<string, PineInputValue> = {}
  for (const input of props.inputs) {
    base[input.id] = input.currentValue
  }
  return base
})

const _propertiesRef = computed<Record<string, PineInputValue>>(() => {
  const ref: Record<string, PineInputValue> = {}
  for (const view of props.propertiesViews) {
    if (isTesterPropertyKey(view.key)) {
      ref[view.key] = view.current
    }
  }
  return ref
})

const _initialCapital = computed<number>(() => {
  const value = _propertiesRef.value['initial_capital']
  return typeof value === 'number' && value > 0 ? value : 10_000
})

const _partition = computed(() => wfoDimensionsFromDrafts(_dimDrafts.value))
const _dimensions = computed<WfoDimension[]>(() => _partition.value.dimensions)
/** Included drafts whose range generates no values: dropped from
 * the space and named under it, never run as empty dimensions. */
const _droppedDims = computed(() => _partition.value.dropped)

function assembleConfig(): WfoConfig {
  return {
    mode: 'expanding',
    cadence: _cadence.value,
    minTrainMonths: _minTrainMonths.value,
    score: _score.value,
    gate: _gate.value,
    minTrainBars: props.initialConfig?.minTrainBars ?? 200,
    dimensions: _dimensions.value,
    // Cross-parameter rules have no editor in Phase 1; a stored
    // config's rules are carried through so re-running a measured
    // space reproduces it exactly.
    exclusions: props.initialConfig?.exclusions ?? [],
    fixedInputs: [
      ..._catDrafts.value.map((draft) => ({
        id: draft.input.id,
        value: draft.value,
        reason: 'categorical-fixed' as const,
      })),
      ..._fixedInputs.value.map((input) => ({
        id: input.id,
        value: input.currentValue,
        reason: 'not-optimisable' as const,
      })),
      ..._presentationInputs.value.map((input) => ({
        id: input.id,
        value: input.currentValue,
        reason: 'not-optimisable' as const,
      })),
      ..._boolDrafts.value.map((draft) => ({
        id: draft.input.id,
        value: draft.input.currentValue,
        reason: 'boolean-default' as const,
      })),
    ],
    booleanPrePass: _boolDrafts.value.flatMap((draft) => {
      const pair = draft.pair
      return pair === undefined
        ? []
        : [
            {
              id: draft.input.id,
              onScore: pair.onScore,
              offScore: pair.offScore,
              delta: pair.delta,
            },
          ]
    }),
    propertiesRef: _propertiesRef.value,
    tieBreakVersion: 1,
    validation: _validation.value,
    search: _search.value,
    budget: _budget.value,
    seed: _seed.value,
    preset: _preset.value,
  }
}

const _foldBuild = computed(() => buildFolds(props.candles, _cadence.value, _minTrainMonths.value))
const _foldCount = computed(() =>
  _foldBuild.value.status === 'ok' ? _foldBuild.value.folds.length : 0,
)
/** The fold count the budget math runs on: a single window is one
 * search over the range, whatever the fold builder says. */
const _effectiveFoldCount = computed(() =>
  _validation.value === 'single-window' ? 1 : _foldCount.value,
)
/**
 * The audit prices the run that will actually happen: a grid at
 * its combination count, a sampled search at its budget. The
 * walk-forward fold structure still gates the display — a window
 * too short for folds has no budget line to show.
 */
const _audit = computed(() => {
  if (_validation.value === 'walk-forward' && _foldBuild.value.status !== 'ok') {
    return undefined
  }
  return _search.value === 'grid'
    ? auditSpace(_dimensions.value, _effectiveFoldCount.value)
    : auditSearchSpace(assembleConfig(), _effectiveFoldCount.value)
})

const _draftErrors = computed<string[]>(() => {
  const errors: string[] = []
  if (_validation.value === 'walk-forward' && _foldBuild.value.status === 'too-short') {
    errors.push(
      t('tester.wfo.tooShort', {
        span: _foldBuild.value.spanMonths,
        min: _minTrainMonths.value,
        needed: _foldBuild.value.neededMonths,
      }),
    )
  }
  for (const draft of _dimDrafts.value) {
    if (!draft.included) {
      continue
    }
    const values = wfoDraftValues(draft)
    if (values.length === 0) {
      // Dropped from the space and named under it (see
      // _droppedDims); its range checks would only add noise.
      continue
    }
    const fallback = numericInputDefault(draft.input)
    if (fallback < draft.min || fallback > draft.max) {
      errors.push(t('tester.wfo.auditDefaultOutside', { title: draft.input.title }))
    }
    if (values.length > WFO_MAX_VALUES_PER_DIMENSION) {
      errors.push(
        t('tester.wfo.auditTooManyValues', {
          title: draft.input.title,
          count: values.length,
          max: WFO_MAX_VALUES_PER_DIMENSION,
        }),
      )
    }
  }
  if (_dimensions.value.length === 0) {
    errors.push(t('tester.wfo.auditNoDimensions'))
  }
  for (const error of _audit.value?.errors ?? []) {
    if (error.startsWith('over-hard-limit')) {
      if (_search.value === 'grid') {
        const largest = largestDimension(_dimensions.value)
        errors.push(
          t('tester.wfo.hardStop', {
            evaluations: _audit.value?.totalEvaluations ?? 0,
            limit: WFO_HARD_EVALUATION_LIMIT,
            title: largest === undefined ? '' : titleOf(largest.inputId),
          }),
        )
      } else {
        // A sampled run's cost is its budget; coarsening the space
        // would not move it, so the remedy named is the budget.
        errors.push(
          t('tester.wfo.hardStopBudget', {
            evaluations: _audit.value?.totalEvaluations ?? 0,
            limit: WFO_HARD_EVALUATION_LIMIT,
          }),
        )
      }
    }
  }
  return errors
})

const _softWarning = computed(() =>
  (_audit.value?.warnings.length ?? 0) > 0
    ? t('tester.wfo.softWarning', { evaluations: _audit.value?.totalEvaluations ?? 0 })
    : undefined,
)

const _randomness = computed(() => sourceUsesRandomness(props.source))

const _overHardLimit = computed(
  () => (_audit.value?.totalEvaluations ?? 0) > WFO_HARD_EVALUATION_LIMIT,
)

function coarsenLargest(): void {
  const largest = largestDimension(_dimensions.value)
  if (largest === undefined) {
    return
  }
  const draft = _dimDrafts.value.find((entry) => entry.input.id === largest.inputId)
  if (draft === undefined) {
    return
  }
  coarsenWfoDraft(draft)
}

// ---------------------------------------------------------------------------
// Run lifecycle

type PanelView = 'setup' | 'running' | 'results'
const _view = ref<PanelView>('setup')

type SetupTab = 'runs' | 'new'
/**
 * Runs is the landing tab: a returning user opens this panel to
 * re-read a finished run, not to configure a new one, so the stored
 * list must not sit under the whole form. onMounted drops the tab
 * to "new" when this device holds no stored runs yet.
 */
const _setupTab = ref<SetupTab>('runs')
const _progress = ref<WfoProgress | undefined>(undefined)
const _progressPercent = computed(() => {
  const progress = _progress.value
  if (progress === undefined || progress.foldsTotal <= 0) {
    return 0
  }
  return Math.min(100, Math.round((progress.foldsCompleted / progress.foldsTotal) * 100))
})
const _record = ref<WfoRunRecord | undefined>(undefined)
const _runError = ref<string | undefined>(undefined)
/** A plain-language outcome line for the setup view (a cancel
 * that applied its best-so-far, a blocked start): not an error,
 * but the user must be able to read what happened. */
const _runInfo = ref<string | undefined>(undefined)
const _jobBlockedNote = ref<string | undefined>(undefined)
/** What the last finished or cancelled run applied, stated on
 * the results view in the run's own terms. */
const _appliedNote = ref<string | undefined>(undefined)
/** The best scored candidate of the running search, tracked from
 * the runner's hooks: every new best is applied to the instance's
 * settings the moment it is scored (live-apply), so this is also
 * what a cancel leaves behind when the run was cut before it
 * could produce a record. */
const _bestSoFar = ref<WfoScoredCandidate | undefined>(undefined)
let _activeJob: WfoActiveJob | undefined
/** The last fold whose winner the live-apply stream wrote to
 * the instance's settings during this walk-forward run: the
 * settle's note names it when the final fold produced no
 * winner of its own. */
const _appliedFoldIndex = ref<number | undefined>(undefined)
const _stored = ref<readonly WfoRunRecord[]>([])
let _pool: WfoPool | undefined
let _cancelFlag: { cancelled: boolean } | undefined

/** The one release of the instance claim, shared by the run's
 * settle (the finally in startRun) and the unmount path: both
 * read the same field and clear it, so a second call is a no-op
 * and neither path can resurrect or strand the claim. */
function releaseActiveJob(): void {
  if (_activeJob !== undefined) {
    releaseWfoJob(_activeJob.jobId)
    _activeJob = undefined
  }
}

/** Whether the instance's settings differ from the script's
 * declared defaults — the setup view warns, before Start, that
 * the run's apply will overwrite them (Simon's rule). Judged
 * from the stored overrides when the owner supplied them (a
 * result view's current value cannot be trusted for this, see
 * wfo-apply), with the views as the fallback. */
const _hasCustomInputs = computed(() =>
  props.currentInputs !== undefined
    ? hasCustomOverrides(props.inputs, props.currentInputs)
    : hasCustomInputValues(props.inputs),
)

function runContext(config: WfoConfig): WfoRunContext {
  return {
    source: props.source,
    symbol: props.symbol,
    timeframe: props.pineTimeframe,
    appTimeframe: props.timeframe,
    candles: props.candles,
    baseInputs: _baseInputs.value,
    properties: toPropertyOverrideRecord(props.propertiesOverrides ?? {}),
    config,
    initialCapital: _initialCapital.value,
    strategyTitle: props.heading ?? '',
    dataSource: props.candleSource ?? '',
    poolSize: wfoPoolSize(),
  }
}

async function testBooleanPair(draft: BoolDraft): Promise<void> {
  draft.testing = true
  draft.pairFailed = false
  const pool = new WfoPool(1)
  try {
    const pair = await runBooleanPair(runContext(assembleConfig()), pool, draft.input.id)
    if (pair === undefined) {
      draft.pairFailed = true
    } else {
      draft.pair = pair
    }
  } finally {
    pool.terminate()
    draft.testing = false
  }
}

/**
 * Hand a configuration to the chart: the emit is the whole
 * contract (the chart view writes it into the instance's layout
 * entry and re-runs that instance), and the usage event rides
 * with it so an apply is never an uncounted action. Applies are
 * emitted only from the live stream (a new best, a fold's
 * winner) — the settle below never emits one, so no path can
 * apply twice or roll an applied configuration back.
 */
function emitApply(request: WfoApplyRequest): void {
  emit('applyInputs', request)
  trackAnalyticsEvent(ANALYTICS_EVENT.optimiserApply, {
    validation: request.validation,
    trigger: request.trigger,
  })
}

/** State a finished (or fold-boundary-cancelled) record's
 * outcome on the results view. Nothing is applied here: the
 * live stream already wrote the winning configurations as they
 * were found — the search's best for a single window, each
 * fold's winner for a walk-forward run — so the note only names
 * what the settings already carry, or why nothing was ever
 * applied. */
function noteFromRecord(record: WfoRunRecord, trigger: 'finished' | 'cancelled'): void {
  if (props.instanceKey === undefined) {
    return
  }
  const validation = resolveWfoAxes(record.config).validation
  if (validation === 'single-window') {
    _appliedNote.value =
      trigger === 'cancelled'
        ? t('tester.wfo.appliedSearchBestCancelled')
        : t('tester.wfo.appliedSearchBest')
    return
  }
  const target = applyTargetForRecord(record)
  if (target !== undefined) {
    _appliedNote.value =
      trigger === 'cancelled'
        ? t('tester.wfo.appliedFinalFoldCancelled', { fold: (target.foldIndex ?? 0) + 1 })
        : t('tester.wfo.appliedFinalFold', { fold: (target.foldIndex ?? 0) + 1 })
    return
  }
  // The final fold produced no winner: the last fold whose
  // winner the live stream applied stays in the settings, and
  // the note says so rather than claiming nothing was applied.
  if (_appliedFoldIndex.value !== undefined) {
    _appliedNote.value =
      trigger === 'cancelled'
        ? t('tester.wfo.appliedFinalFoldCancelled', { fold: _appliedFoldIndex.value + 1 })
        : t('tester.wfo.appliedEarlierFold', { fold: _appliedFoldIndex.value + 1 })
    return
  }
  _appliedNote.value = t('tester.wfo.appliedNone')
}

/** State the outcome when a cancelled run produced no record
 * at all (its pool died mid-search): whatever the live stream
 * had already applied stays applied — the best-so-far of a
 * single-window search, the last completed fold's winner of a
 * walk-forward run — and the note names it, or says plainly
 * that nothing was ever scored. */
function noteCancelledWithoutRecord(config: WfoConfig): void {
  if (props.instanceKey === undefined) {
    return
  }
  const validation = resolveWfoAxes(config).validation
  if (validation === 'walk-forward') {
    _runInfo.value =
      _appliedFoldIndex.value !== undefined
        ? t('tester.wfo.appliedFinalFoldCancelled', { fold: _appliedFoldIndex.value + 1 })
        : t('tester.wfo.cancelledNoBest')
    return
  }
  _runInfo.value =
    _bestSoFar.value !== undefined
      ? t('tester.wfo.appliedSearchBestCancelled')
      : t('tester.wfo.cancelledNoBest')
}

async function startRun(): Promise<void> {
  const config = assembleConfig()
  const axes = resolveWfoAxes(config)
  // One optimisation job per script instance, in either mode:
  // the job's outcome is applied to the instance's settings, so
  // a second live job on the same instance would race it. The
  // claim is this session's half of the rule; the durability
  // job store enforces the same instanceKey across sessions.
  if (props.instanceKey !== undefined) {
    const label = t('tester.wfo.jobLabel', {
      title: props.heading ?? props.symbol,
      validation: validationLabel(axes.validation),
      search: searchLabel(axes.search),
    })
    const claim = acquireWfoJob({
      instanceKey: props.instanceKey,
      jobId: `${props.instanceKey}#${Date.now()}`,
      label,
      startedAtMs: Date.now(),
    })
    if (!claim.ok) {
      _jobBlockedNote.value = t('tester.wfo.jobBlockedNote', { job: claim.error.label })
      return
    }
    _activeJob = claim.value
  }
  _jobBlockedNote.value = undefined
  try {
    emit('configChange', config)
    _runError.value = undefined
    _runInfo.value = undefined
    _appliedNote.value = undefined
    _bestSoFar.value = undefined
    _appliedFoldIndex.value = undefined
    _view.value = 'running'
    _progress.value = undefined
    const poolSize = wfoPoolSize()
    _pool = new WfoPool(poolSize)
    _cancelFlag = { cancelled: false }
    const runner = axes.validation === 'single-window' ? runSingleWindow : runWalkForward
    // The preview seam: a single-window search shows each trial
    // on the chart as it is evaluated (the chart view coalesces
    // to the latest trial, so a fast search never queues stale
    // previews). A walk-forward run gets NO preview — it takes
    // too long to watch combinations (Simon, 2026-12-31).
    // The live-apply stream rides the same hooks (Simon's rule,
    // 2026-12-31): a single-window search applies every new best
    // the moment it is scored, a walk-forward run applies each
    // fold's winner the moment that fold completes — so at any
    // moment, including at the settle, the instance's settings
    // already carry the best configuration found so far.
    const hooks: WfoRunHooks = {
      onTrialStart: (_foldIndex, candidate) => {
        if (axes.validation === 'single-window' && props.instanceKey !== undefined) {
          emit('previewInputs', candidate.inputs)
        }
      },
      onCandidateScored: (_foldIndex, entry) => {
        const update = liveBestUpdate(_bestSoFar.value, entry)
        _bestSoFar.value = update.best
        if (
          update.isNewBest &&
          axes.validation === 'single-window' &&
          props.instanceKey !== undefined
        ) {
          emitApply({
            inputs: entry.candidate.inputs,
            validation: 'single-window',
            trigger: 'new_best',
          })
        }
      },
      onFoldWinner: (foldIndex, inputs) => {
        if (props.instanceKey === undefined) {
          return
        }
        _appliedFoldIndex.value = foldIndex
        emitApply({ inputs, validation: 'walk-forward', trigger: 'new_best', foldIndex })
      },
    }
    const result = await runner(
      runContext(config),
      _pool,
      (progress) => {
        _progress.value = progress
      },
      _cancelFlag,
      hooks,
    )
    _pool.terminate()
    _pool = undefined
    // The runner's own cancelled verdict counts beside the flag:
    // a cancel landing at the finish boundary settles the run as
    // cancelled from inside the runner, and the settle here must
    // read that outcome the same way whichever step noticed first.
    const wasCancelled = _cancelFlag.cancelled || (!result.ok && result.error.kind === 'cancelled')
    if (!result.ok) {
      _setupTab.value = 'new'
      _view.value = 'setup'
      if (!wasCancelled) {
        _runError.value =
          result.error.kind === 'too-short'
            ? t('tester.wfo.tooShort', {
                span: result.error.spanMonths,
                min: config.minTrainMonths,
                needed: result.error.neededMonths,
              })
            : result.error.kind === 'probe-failed'
              ? t('tester.wfo.probeFailed', { message: result.error.message })
              : t('tester.wfo.auditNoDimensions')
      } else {
        noteCancelledWithoutRecord(config)
      }
      return
    }
    let record = result.value
    record = await attachFunding(record)
    _record.value = record
    await saveWfoResult(record)
    _stored.value = await listWfoResults()
    emit('resultSummary', {
      configHash: record.configHash,
      createdAtMs: record.createdAtMs,
      foldsMeasured: record.folds.filter((fold) => fold.oos !== null).length,
      foldsTotal: record.foldsTotal,
      coverage: record.coverage,
      stitchedNetProfitPct: record.stitched.netProfitPct,
      stitchedStern: record.stitched.stern,
      stitchedCalmar: record.stitched.calmar,
    })
    noteFromRecord(record, wasCancelled ? 'cancelled' : 'finished')
    _view.value = 'results'
  } finally {
    releaseActiveJob()
  }
}

function cancelRun(): void {
  if (_cancelFlag) {
    _cancelFlag.cancelled = true
  }
  _pool?.terminate()
}

async function attachFunding(record: WfoRunRecord): Promise<WfoRunRecord> {
  if (props.symbolId === undefined || record.stitchedTrades.length === 0) {
    return record
  }
  let sinceMs = Number.POSITIVE_INFINITY
  let untilMs = Number.NEGATIVE_INFINITY
  for (const trade of record.stitchedTrades) {
    sinceMs = Math.min(sinceMs, trade.entryTimeMs)
    untilMs = Math.max(untilMs, trade.exitTimeMs)
  }
  const range: FundingRange = { sinceMs, untilMs }
  const path =
    `/funding/crypto?symbolId=${encodeURIComponent(props.symbolId)}` +
    `&sinceMs=${range.sinceMs}&untilMs=${range.untilMs}` +
    (props.candleSource === undefined ? '' : `&source=${props.candleSource}`)
  const result = await getJson(path, fundingHistoryResponseSchema, auth.accessToken)
  if (!result.ok) {
    return record
  }
  const points: readonly FundingRatePoint[] = result.value.points
  return attachWfoFunding(record, points, props.candles, range)
}

function exportCsv(): void {
  const record = _record.value
  if (record === undefined) {
    return
  }
  const csv = buildWfoCsv(record, titleOf)
  downloadTesterExport(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    testerExportFilename(
      `${record.strategyTitle} WFO`,
      props.symbolId,
      props.timeframe,
      new Date(record.createdAtMs),
      'csv',
    ),
  )
}

async function openStored(record: WfoRunRecord): Promise<void> {
  const loaded = await loadWfoResult(record.configHash)
  if (loaded !== undefined) {
    _record.value = loaded
    _view.value = 'results'
  }
}

async function removeStored(record: WfoRunRecord): Promise<void> {
  await deleteWfoResult(record.configHash)
  _stored.value = await listWfoResults()
}

function newRun(): void {
  _setupTab.value = 'new'
  _view.value = 'setup'
}

/**
 * The candidate handoff: the same panel, the same space, with the
 * validation axis switched to walk-forward. The search axis stays
 * as the candidate run had it, so the preset lands on
 * walk-forward validation when the candidate came from Bayesian.
 */
function validateWithWfo(): void {
  _validation.value = 'walk-forward'
  _setupTab.value = 'new'
  _view.value = 'setup'
}

const _recordAxes = computed(() =>
  _record.value === undefined ? undefined : resolveWfoAxes(_record.value.config),
)
const _isCandidate = computed(() => _recordAxes.value?.validation === 'single-window')

/** Sparkline points for one fold's best-so-far curve, normalised
 * to the curve's own range: the shape is the readout (still
 * climbing, flattened, stuck), the axis numbers live in the fold
 * table beside it. */
function curvePoints(curve: readonly (number | null)[]): string {
  const finite = curve.filter((value): value is number => value !== null)
  if (finite.length < 2) {
    return ''
  }
  const min = Math.min(...finite)
  const max = Math.max(...finite)
  const span = max - min || 1
  return curve
    .map((value, index) => {
      const x = 1 + (index / (curve.length - 1)) * 118
      const y = value === null ? 26 : 25 - ((value - min) / span) * 22
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

const _curves = computed(() =>
  (_record.value?.folds ?? []).filter((fold) => (fold.curve?.length ?? 0) >= 2),
)

onMounted(async () => {
  _stored.value = await listWfoResults()
  if (_stored.value.length === 0) {
    _setupTab.value = 'new'
  }
  if (props.storedSummary !== undefined) {
    const local = _stored.value.find(
      (entry) => entry.configHash === props.storedSummary?.configHash,
    )
    if (local !== undefined) {
      _record.value = local
      _view.value = 'results'
    }
  }
})

onUnmounted(() => {
  _pool?.terminate()
  releaseActiveJob()
})

// ---------------------------------------------------------------------------
// Stitched equity chart (same treatment as the tester's overview)

const _chartContainer = ref<HTMLDivElement | undefined>(undefined)
let _chart: IChartApi | undefined
let _equitySeries: ISeriesApi<'Area'> | undefined
let _resizeObserver: ResizeObserver | undefined

function applyEquity(): void {
  if (!_chart || _record.value === undefined) {
    return
  }
  if (_equitySeries) {
    _chart.removeSeries(_equitySeries)
    _equitySeries = undefined
  }
  const line = _chart.addSeries(AreaSeries, {
    lineColor: CHART_THEME.crosshair,
    topColor: 'rgba(154, 138, 198, 0.28)',
    bottomColor: 'rgba(154, 138, 198, 0.02)',
    lineWidth: 1,
    priceLineVisible: false,
    lastValueVisible: true,
    crosshairMarkerVisible: false,
  })
  line.setData(
    _record.value.stitchedEquity.map((point) => ({
      time: Math.floor(point.timeMs / 1000) as UTCTimestamp,
      value: point.equity,
    })),
  )
  _equitySeries = line
  _chart.timeScale().fitContent()
}

function syncChart(): void {
  if (!_chartContainer.value) {
    if (_chart) {
      _resizeObserver?.disconnect()
      _chart.remove()
      _chart = undefined
      _equitySeries = undefined
    }
    return
  }
  if (_chart) {
    return
  }
  _chart = createChart(_chartContainer.value, {
    height: _chartContainer.value.clientHeight || 200,
    width: _chartContainer.value.clientWidth,
    layout: {
      background: { color: CHART_THEME.background },
      textColor: CHART_THEME.text,
      fontFamily: "Consolas, 'Cascadia Code', monospace",
      attributionLogo: false,
    },
    grid: { vertLines: { color: CHART_THEME.grid }, horzLines: { color: CHART_THEME.grid } },
    timeScale: { timeVisible: true, secondsVisible: false },
  })
  applyEquity()
  _resizeObserver = new ResizeObserver((entries) => {
    const entry = entries[0]
    if (entry && _chart) {
      _chart.applyOptions({ width: entry.contentRect.width, height: entry.contentRect.height })
      _chart.timeScale().fitContent()
    }
  })
  _resizeObserver.observe(_chartContainer.value)
}

watch(_record, () => {
  void nextTick(() => {
    syncChart()
    applyEquity()
  })
})
watch(_view, () => {
  void nextTick(syncChart)
})

const _disclosure = computed(() =>
  _record.value === undefined ? [] : wfoDisclosureLines(_record.value, titleOf),
)
const _stability = computed(() =>
  _record.value === undefined
    ? []
    : winnerDistribution(_record.value.folds, _record.value.config.dimensions),
)

function stabilityEntries(entries: readonly { value: PineInputValue; folds: number }[]): string {
  return entries.map((entry) => `${formatWfoValue(entry.value)} ×${entry.folds}`).join(', ')
}

function winnerLabel(fold: WfoRunRecord['folds'][number]): string {
  return Object.entries(fold.winnerVaried)
    .map(([id, value]) => `${titleOf(id)}=${formatWfoValue(value)}`)
    .join(', ')
}

function gateLabel(fold: WfoRunRecord['folds'][number]): string {
  return fold.gate === 'passed'
    ? t('tester.wfo.gatePassed')
    : fold.gate === 'off'
      ? t('tester.wfo.off')
      : fold.gate
}

function foldFlags(fold: WfoRunRecord['folds'][number]): string {
  const flags: string[] = []
  if (fold.partial) {
    flags.push(t('tester.wfo.flagPartial'))
  }
  if (fold.gate === 'blocked') {
    flags.push(t('tester.wfo.flagGateBlocked'))
  }
  if (fold.gate === 'score-undefined') {
    flags.push(t('tester.wfo.flagScoreUndefined'))
  }
  if (fold.gate === 'failed') {
    flags.push(t('tester.wfo.flagFailed'))
  }
  if (fold.gate === 'train-too-short') {
    flags.push(t('tester.wfo.flagTrainTooShort'))
  }
  return flags.join('; ')
}
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3" data-testid="wfo-panel">
    <!-- The panel lives in the bottom sheet's single scroll region,
         whose compact snap shows only a slice of this long panel:
         the header sticks to the sheet's top so Back (and with it
         the way out of a running job's view) stays reachable at
         any scroll depth, instead of scrolling away with the form. -->
    <header
      class="sticky top-0 z-10 -mx-3 flex items-center gap-2 border-b border-border bg-surface px-3 py-1.5"
    >
      <button
        type="button"
        class="flex min-h-8 items-center gap-1 rounded border border-border px-2 py-1 text-[12px] text-muted outline-none focus:border-accent"
        data-testid="wfo-back"
        @click="emit('close')"
      >
        <PhArrowLeft :size="14" aria-hidden="true" />
        <span>{{ t('tester.wfo.backToTester') }}</span>
      </button>
      <PhSteps :size="16" aria-hidden="true" class="shrink-0 text-accent" />
      <h3 class="min-w-0 flex-1 truncate text-[13px] font-semibold">{{ t('tester.wfo.title') }}</h3>
    </header>

    <template v-if="_view === 'setup'">
      <div role="tablist" class="flex flex-wrap gap-1" data-testid="wfo-tabs">
        <button
          type="button"
          role="tab"
          class="flex min-h-8 items-center gap-1 rounded border px-2 py-1 text-label outline-none focus:border-accent"
          :class="
            _setupTab === 'runs'
              ? 'border-accent bg-surface-muted text-fg'
              : 'border-border text-muted'
          "
          data-testid="wfo-tab-runs"
          :aria-selected="_setupTab === 'runs'"
          @click="_setupTab = 'runs'"
        >
          <span>{{ t('tester.wfo.runsTab') }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="flex min-h-8 items-center gap-1 rounded border px-2 py-1 text-label outline-none focus:border-accent"
          :class="
            _setupTab === 'new'
              ? 'border-accent bg-surface-muted text-fg'
              : 'border-border text-muted'
          "
          data-testid="wfo-tab-new"
          :aria-selected="_setupTab === 'new'"
          @click="_setupTab = 'new'"
        >
          <span>{{ t('tester.wfo.newTab') }}</span>
        </button>
      </div>

      <template v-if="_setupTab === 'new'">
        <p class="text-[12px] text-muted">{{ t('tester.wfo.deviceNote') }}</p>
        <p v-if="_randomness" class="text-[12px] text-short" data-testid="wfo-randomness">
          {{ t('tester.wfo.randomnessWarning') }}
        </p>
        <p v-if="_runError" class="text-[12px] text-short" data-testid="wfo-run-error">
          {{ _runError }}
        </p>
        <p v-if="_runInfo" class="text-[12px] text-fg" data-testid="wfo-run-info">
          {{ _runInfo }}
        </p>
        <p v-if="_jobBlockedNote" class="text-[12px] text-short" data-testid="wfo-job-blocked">
          {{ _jobBlockedNote }}
        </p>

        <fieldset class="flex flex-col gap-2">
          <legend class="text-[12px] font-semibold">{{ t('tester.wfo.settingsTitle') }}</legend>
          <div class="flex flex-wrap items-center gap-2">
            <label class="flex items-center gap-1 text-[12px] text-muted">
              {{ t('tester.wfo.cadenceLabel') }}
              <select
                v-model="_cadence"
                class="h-8 rounded-md border border-border bg-surface-muted px-1.5 text-[13px] text-fg"
                data-testid="wfo-cadence"
              >
                <option value="week">{{ t('tester.wfo.cadence.week') }}</option>
                <option value="month">{{ t('tester.wfo.cadence.month') }}</option>
                <option value="quarter">{{ t('tester.wfo.cadence.quarter') }}</option>
              </select>
            </label>
            <label class="flex items-center gap-1 text-[12px] text-muted">
              {{ t('tester.wfo.minTrainLabel') }}
              <input
                v-model.number="_minTrainMonths"
                type="number"
                min="1"
                max="60"
                class="h-8 w-16 rounded-md border border-border bg-surface-muted px-1.5 text-[13px] text-fg"
                data-testid="wfo-min-train"
              />
            </label>
            <label class="flex items-center gap-1 text-[12px] text-muted">
              {{ t('tester.wfo.scoreLabel') }}
              <select
                v-model="_score"
                class="h-8 rounded-md border border-border bg-surface-muted px-1.5 text-[13px] text-fg"
                data-testid="wfo-score"
              >
                <option value="stern">STERN</option>
                <option value="calmar">Calmar</option>
              </select>
            </label>
          </div>
          <label class="flex items-start gap-2 text-[12px] text-fg">
            <input v-model="_gate" type="checkbox" class="mt-0.5" data-testid="wfo-gate" />
            <span>
              {{ t('tester.wfo.gateLabel') }}
              <span class="block text-muted">{{ t('tester.wfo.gateHint') }}</span>
            </span>
          </label>
        </fieldset>

        <fieldset class="flex flex-col gap-2">
          <legend class="text-[12px] font-semibold">{{ t('tester.wfo.axesTitle') }}</legend>
          <div class="flex flex-wrap gap-1" data-testid="wfo-presets">
            <button
              type="button"
              class="flex min-h-8 items-center rounded border px-2 py-1 text-label outline-none focus:border-accent"
              :class="
                _preset === 'quick'
                  ? 'border-accent bg-surface-muted text-fg'
                  : 'border-border text-muted'
              "
              data-testid="wfo-preset-quick"
              @click="applyPreset('quick')"
            >
              {{ t('tester.wfo.presetQuick') }}
            </button>
            <button
              type="button"
              class="flex min-h-8 items-center rounded border px-2 py-1 text-label outline-none focus:border-accent"
              :class="
                _preset === 'walk-forward-validation'
                  ? 'border-accent bg-surface-muted text-fg'
                  : 'border-border text-muted'
              "
              data-testid="wfo-preset-walk-forward"
              @click="applyPreset('walk-forward-validation')"
            >
              {{ t('tester.wfo.presetWalkForward') }}
            </button>
            <span
              class="flex min-h-8 items-center rounded border px-2 py-1 text-label"
              :class="
                _preset === 'custom'
                  ? 'border-accent bg-surface-muted text-fg'
                  : 'border-border text-muted'
              "
              data-testid="wfo-preset-custom"
            >
              {{ t('tester.wfo.presetCustom') }}
            </span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <label class="flex items-center gap-1 text-[12px] text-muted">
              {{ t('tester.wfo.validationLabel') }}
              <select
                v-model="_validation"
                class="h-8 rounded-md border border-border bg-surface-muted px-1.5 text-[13px] text-fg"
                data-testid="wfo-validation"
              >
                <option value="walk-forward">{{ t('tester.wfo.validationWalkForward') }}</option>
                <option value="single-window">{{ t('tester.wfo.validationSingle') }}</option>
              </select>
            </label>
            <label class="flex items-center gap-1 text-[12px] text-muted">
              {{ t('tester.wfo.searchLabel') }}
              <select
                v-model="_search"
                class="h-8 rounded-md border border-border bg-surface-muted px-1.5 text-[13px] text-fg"
                data-testid="wfo-search"
              >
                <option value="bayesian">{{ t('tester.wfo.searchBayesian') }}</option>
                <option value="grid">{{ t('tester.wfo.searchGrid') }}</option>
                <option value="random">{{ t('tester.wfo.searchRandom') }}</option>
              </select>
            </label>
            <label v-if="_search !== 'grid'" class="flex items-center gap-1 text-[12px] text-muted">
              {{ t('tester.wfo.budgetLabel') }}
              <input
                v-model.number="_budget"
                type="number"
                min="1"
                max="25000"
                class="h-8 w-20 rounded-md border border-border bg-surface-muted px-1.5 text-[13px] text-fg"
                data-testid="wfo-budget-input"
              />
            </label>
            <label v-if="_search !== 'grid'" class="flex items-center gap-1 text-[12px] text-muted">
              {{ t('tester.wfo.seedLabel') }}
              <input
                v-model.number="_seed"
                type="number"
                class="h-8 w-20 rounded-md border border-border bg-surface-muted px-1.5 text-[13px] text-fg"
                data-testid="wfo-seed"
              />
            </label>
          </div>
          <p class="text-[11px] text-muted">{{ t('tester.wfo.axesNote') }}</p>
        </fieldset>

        <fieldset class="flex flex-col gap-2">
          <legend class="text-[12px] font-semibold">{{ t('tester.wfo.spaceTitle') }}</legend>
          <div
            v-for="draft in _dimDrafts"
            :key="draft.input.id"
            class="flex flex-col gap-1 rounded-md border border-border bg-surface-muted p-2"
          >
            <div class="flex flex-wrap items-center gap-2">
              <label class="flex items-center gap-1 text-[12px] font-medium">
                <input v-model="draft.included" type="checkbox" />
                {{ draft.input.title }}
              </label>
              <span class="text-[11px] text-muted">{{ t('tester.wfo.inSpace') }}</span>
            </div>
            <div
              v-if="draft.included"
              class="flex flex-wrap items-center gap-2 text-[12px] text-muted"
            >
              <label class="flex items-center gap-1">
                {{ t('tester.wfo.minLabel') }}
                <input
                  v-model.number="draft.min"
                  type="number"
                  class="h-7 w-20 rounded border border-border bg-surface px-1 text-fg"
                />
              </label>
              <label class="flex items-center gap-1">
                {{ t('tester.wfo.maxLabel') }}
                <input
                  v-model.number="draft.max"
                  type="number"
                  class="h-7 w-20 rounded border border-border bg-surface px-1 text-fg"
                />
              </label>
              <select
                v-if="draft.input.type === 'integer'"
                v-model="draft.stepMode"
                class="h-7 rounded border border-border bg-surface px-1 text-fg"
              >
                <option value="linear">{{ t('tester.wfo.stepLinear') }}</option>
                <option value="fibonacci">{{ t('tester.wfo.stepFibonacci') }}</option>
              </select>
              <label v-if="draft.stepMode === 'linear'" class="flex items-center gap-1">
                {{ t('tester.wfo.stepLabel') }}
                <input
                  v-model.number="draft.step"
                  type="number"
                  class="h-7 w-16 rounded border border-border bg-surface px-1 text-fg"
                />
              </label>
              <span class="text-[11px] text-fg">
                {{ t('tester.wfo.valuesLabel', { values: wfoDraftValues(draft).join(', ') }) }}
              </span>
            </div>
          </div>

          <div
            v-for="draft in _catDrafts"
            :key="draft.input.id"
            class="flex flex-wrap items-center gap-2 text-[12px]"
          >
            <span class="font-medium">{{ draft.input.title }}</span>
            <select
              v-model="draft.value"
              class="h-7 rounded border border-border bg-surface-muted px-1 text-fg"
            >
              <option
                v-for="option in draft.input.options ?? []"
                :key="String(option)"
                :value="option"
              >
                {{ formatWfoValue(option) }}
              </option>
            </select>
            <span class="text-muted">{{
              t('tester.wfo.fixedAtLabel', { value: formatWfoValue(draft.value) })
            }}</span>
          </div>
          <p v-if="_catDrafts.length > 0" class="text-[11px] text-muted">
            {{ t('tester.wfo.categoricalNote') }}
          </p>

          <div v-if="_notInSpace.length > 0" class="flex flex-col gap-0.5">
            <span class="text-[12px] font-semibold">{{ t('tester.wfo.notInSpaceTitle') }}</span>
            <span v-for="entry in _notInSpace" :key="entry.input.id" class="text-[11px] text-muted">
              {{ entry.input.title }}: {{ formatWfoValue(entry.input.currentValue) }}
              <template v-if="entry.presentation">
                · {{ t('tester.wfo.presentationTag') }}
              </template>
            </span>
          </div>

          <p
            v-for="draft in _droppedDims"
            :key="draft.input.id"
            class="text-[11px] text-short"
            data-testid="wfo-dropped-dim"
          >
            {{ t('tester.wfo.droppedEmptyLine', { title: draft.input.title }) }}
          </p>

          <div v-if="_boolDrafts.length > 0" class="flex flex-col gap-1">
            <span class="text-[12px] font-semibold">{{ t('tester.wfo.booleansTitle') }}</span>
            <div
              v-for="draft in _boolDrafts"
              :key="draft.input.id"
              class="flex flex-wrap items-center gap-2 text-[12px]"
            >
              <span class="font-medium">{{ draft.input.title }}</span>
              <span class="text-muted">{{ formatWfoValue(draft.input.currentValue) }}</span>
              <button
                type="button"
                class="flex min-h-7 items-center rounded border border-border px-2 py-0.5 text-[11px] text-muted outline-none focus:border-accent"
                :disabled="draft.testing"
                @click="testBooleanPair(draft)"
              >
                {{ t('tester.wfo.testPairButton') }}
              </button>
              <span v-if="draft.pair" class="text-fg">
                {{
                  t('tester.wfo.pairResult', {
                    on: format(draft.pair.onScore, 1),
                    off: format(draft.pair.offScore, 1),
                    delta: format(draft.pair.delta, 1),
                  })
                }}
              </span>
              <span v-else-if="draft.pairFailed" class="text-muted">
                {{ t('tester.wfo.pairUnscoreable') }}
              </span>
            </div>
          </div>
        </fieldset>

        <div v-if="_autoFit.length > 0" class="flex flex-col gap-0.5" data-testid="wfo-auto-fit">
          <span class="text-[11px] text-muted">
            {{ t('tester.wfo.autoFitNote', { limit: WFO_HARD_EVALUATION_LIMIT }) }}
          </span>
          <span
            v-for="adjustment in _autoFit"
            :key="adjustment.inputId"
            class="text-[11px] text-muted"
          >
            {{
              t('tester.wfo.autoFitLine', {
                title: adjustment.title,
                from: adjustment.fromValues,
                to: adjustment.toValues,
              })
            }}
          </span>
        </div>

        <div class="flex flex-col gap-1 text-[12px]">
          <p v-if="_audit && _search === 'grid'" class="text-fg" data-testid="wfo-budget">
            {{
              t('tester.wfo.budgetLine', {
                combinations: _audit.combinations,
                folds: _effectiveFoldCount,
                evaluations: _audit.totalEvaluations,
              })
            }}
          </p>
          <p v-if="_audit && _search !== 'grid'" class="text-fg" data-testid="wfo-budget">
            {{
              t('tester.wfo.budgetLineSearch', {
                budget: _budget,
                folds: _effectiveFoldCount,
                evaluations: _audit.totalEvaluations,
              })
            }}
          </p>
          <p class="text-muted">
            {{
              t('tester.wfo.multipleTesting', {
                count: _search === 'grid' ? (_audit?.combinations ?? 0) : _budget,
              })
            }}
          </p>
          <p v-if="_softWarning" class="text-short">{{ _softWarning }}</p>
          <p v-for="error in _draftErrors" :key="error" class="text-short">{{ error }}</p>
          <!-- The apply promise, stated before Start (Simon's
               rule): a run that ends or is cancelled writes its
               best configuration into the instance's settings.
               With custom values in place the line names the
               overwrite and the way back, before it can happen. -->
          <p v-if="_hasCustomInputs" class="text-short" data-testid="wfo-apply-warning">
            {{ t('tester.wfo.applyOverwriteWarning') }}
          </p>
          <p v-else class="text-muted" data-testid="wfo-apply-note">
            {{ t('tester.wfo.applyNote') }}
          </p>
        </div>

        <!-- The primary action rides a bar stuck to the sheet's
           bottom edge: the space form above it is long, and a start
           button that only exists at the form's end is a button
           the phone user has to go hunting for. The bar carries
           the one status line that decides whether Start can run
           (the first blocking error, else the budget), so a
           disabled Start always has its reason on screen. -->
        <div
          class="sticky bottom-0 z-10 -mx-3 flex flex-col gap-1 border-t border-border bg-surface px-3 py-2"
        >
          <p v-if="_draftErrors.length > 0" class="text-[11px] text-short">
            {{ _draftErrors[0] }}
          </p>
          <p v-else-if="_audit && _search === 'grid'" class="text-[11px] text-muted">
            {{
              t('tester.wfo.budgetLine', {
                combinations: _audit.combinations,
                folds: _effectiveFoldCount,
                evaluations: _audit.totalEvaluations,
              })
            }}
          </p>
          <p v-else-if="_audit" class="text-[11px] text-muted">
            {{
              t('tester.wfo.budgetLineSearch', {
                budget: _budget,
                folds: _effectiveFoldCount,
                evaluations: _audit.totalEvaluations,
              })
            }}
          </p>
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              class="flex min-h-8 items-center gap-1 rounded border border-accent px-3 py-1 text-[12px] text-fg outline-none focus:border-accent disabled:opacity-40"
              data-testid="wfo-start"
              :disabled="_draftErrors.length > 0"
              @click="startRun"
            >
              <PhPlay :size="14" aria-hidden="true" />
              <span>{{
                _validation === 'single-window'
                  ? t('tester.wfo.startButtonSingle')
                  : t('tester.wfo.startButton')
              }}</span>
            </button>
            <button
              v-if="_audit && _overHardLimit && _search === 'grid'"
              type="button"
              class="flex min-h-8 items-center rounded border border-border px-2 py-1 text-[12px] text-muted outline-none focus:border-accent"
              @click="coarsenLargest"
            >
              {{
                t('tester.wfo.coarsenButton', {
                  title: titleOf(largestDimension(_dimensions)?.inputId ?? ''),
                })
              }}
            </button>
          </div>
        </div>
      </template>

      <template v-else>
        <div v-if="props.storedSummary && !_record" class="flex flex-col gap-1 text-[12px]">
          <span class="font-semibold">{{ t('tester.wfo.storedTitle') }}</span>
          <span class="text-muted">
            {{
              t('tester.wfo.storedLine', {
                date: formatIsoMinute(props.storedSummary.createdAtMs),
                folds: props.storedSummary.foldsMeasured,
                total: props.storedSummary.foldsTotal,
                pct:
                  props.storedSummary.stitchedNetProfitPct === null
                    ? t('tester.wfo.notAvailable')
                    : `${format(props.storedSummary.stitchedNetProfitPct)}%`,
              })
            }}
          </span>
          <span class="text-muted">{{ t('tester.wfo.storedNote') }}</span>
        </div>

        <div v-if="_stored.length > 0" class="flex flex-col gap-1">
          <span class="text-[12px] font-semibold">{{ t('tester.wfo.storedTitle') }}</span>
          <div
            v-for="stored in _stored"
            :key="stored.configHash"
            class="flex flex-col gap-0.5 text-[12px]"
          >
            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                class="text-left text-fg underline-offset-2 hover:underline"
                @click="openStored(stored)"
              >
                {{
                  t('tester.wfo.storedLine', {
                    date: formatIsoMinute(stored.createdAtMs),
                    folds: stored.folds.filter((fold) => fold.oos !== null).length,
                    total: stored.foldsTotal,
                    pct:
                      stored.stitched.netProfitPct === null
                        ? t('tester.wfo.notAvailable')
                        : `${format(stored.stitched.netProfitPct)}%`,
                  })
                }}
              </button>
              <button
                type="button"
                class="flex min-h-7 items-center rounded border border-border px-1.5 text-muted outline-none focus:border-accent"
                :aria-label="t('tester.wfo.storedTitle')"
                @click="removeStored(stored)"
              >
                <PhTrash :size="12" aria-hidden="true" />
              </button>
            </div>
            <span class="text-[11px] text-muted" data-testid="wfo-stored-tags">
              {{ storedTags(stored) }}
            </span>
          </div>
        </div>

        <p
          v-if="_stored.length === 0 && props.storedSummary === undefined"
          class="text-[12px] text-muted"
          data-testid="wfo-runs-empty"
        >
          {{ t('tester.wfo.runsEmpty') }}
        </p>
      </template>
    </template>

    <template v-else-if="_view === 'running'">
      <p class="text-[12px] text-fg" data-testid="wfo-progress">
        {{
          t('tester.wfo.progressLine', {
            done: _progress?.foldsCompleted ?? 0,
            total: _progress?.foldsTotal ?? 0,
            candidates: _progress?.candidatesCompleted ?? 0,
          })
        }}
      </p>
      <p
        v-if="_progress?.foldTrials !== undefined"
        class="text-[12px] text-muted"
        data-testid="wfo-progress-search"
      >
        {{
          t('tester.wfo.progressBest', {
            trials: _progress.foldTrials,
            best:
              _progress.bestScore === undefined
                ? t('tester.wfo.notAvailable')
                : format(_progress.bestScore, 1),
          })
        }}
        <template v-if="_progress?.bestClosedTrades !== undefined">
          · {{ t('tester.wfo.progressBestTrades', { count: _progress.bestClosedTrades }) }}
        </template>
      </p>
      <!-- A bar, not only the sentence: job state has to read at a
           glance on the phone, including right after the sheet was
           re-opened mid-run. -->
      <div
        class="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted"
        role="progressbar"
        :aria-valuemin="0"
        :aria-valuemax="100"
        :aria-valuenow="_progressPercent"
        data-testid="wfo-progress-bar"
      >
        <div class="h-full rounded-full bg-accent" :style="{ width: `${_progressPercent}%` }" />
      </div>
      <p class="text-[12px] text-muted">
        {{ t('tester.wfo.elapsed', { time: formatDuration(_progress?.elapsedMs ?? 0) }) }}
        <template v-if="_progress?.estimatedTotalMs !== undefined">
          ·
          {{
            t('tester.wfo.remaining', {
              time: formatDuration(
                Math.max(0, (_progress?.estimatedTotalMs ?? 0) - (_progress?.elapsedMs ?? 0)),
              ),
            })
          }}
        </template>
      </p>
      <p v-if="_progress?.probeMs" class="text-[11px] text-muted">
        {{
          t('tester.wfo.estimateAbout', { time: formatDuration(_progress.estimatedTotalMs ?? 0) })
        }}
      </p>
      <div>
        <button
          type="button"
          class="flex min-h-8 items-center gap-1 rounded border border-border px-3 py-1 text-[12px] text-fg outline-none focus:border-accent"
          data-testid="wfo-cancel"
          @click="cancelRun"
        >
          <PhX :size="14" aria-hidden="true" />
          <span>{{ t('tester.wfo.cancelButton') }}</span>
        </button>
      </div>
      <p class="text-[11px] text-muted">{{ t('tester.wfo.closeCancelsRun') }}</p>
    </template>

    <template v-else-if="_view === 'results' && _record">
      <p v-if="!_isCandidate" class="text-[12px] text-muted">{{ t('tester.wfo.headlineNote') }}</p>
      <div
        v-if="_isCandidate"
        class="flex flex-col gap-0.5 rounded-md border border-accent bg-surface-muted p-2"
        data-testid="wfo-candidate-banner"
      >
        <p class="text-[12px] font-semibold text-fg">{{ t('tester.wfo.candidateLabel') }}</p>
        <p class="text-[11px] text-muted">{{ t('tester.wfo.candidateNote') }}</p>
      </div>
      <p class="text-[12px] text-fg">
        {{ t('tester.wfo.cadence.' + _record.config.cadence) }} · STERN/Calmar:
        {{ _record.config.score === 'stern' ? 'STERN' : 'Calmar' }} · {{ t('tester.wfo.colGate') }}:
        {{ _record.config.gate ? t('tester.wfo.on') : t('tester.wfo.off') }} ·
        {{
          _record.coverage === 'cancelled'
            ? t('tester.wfo.coverageCancelled')
            : t('tester.wfo.coverageComplete')
        }}
        · #{{ _record.configHash.slice(0, 8) }}
      </p>
      <p v-if="_recordAxes" class="text-[12px] text-muted" data-testid="wfo-result-tags">
        {{ presetLabel(_recordAxes.preset) }} · {{ validationLabel(_recordAxes.validation) }} ·
        {{ searchLabel(_recordAxes.search) }}
        <template v-if="_record.exhaustive"> · {{ t('tester.wfo.exhaustiveTag') }}</template>
      </p>
      <p v-if="_appliedNote" class="text-[12px] text-fg" data-testid="wfo-applied-note">
        {{ _appliedNote }}
      </p>

      <div class="flex flex-col gap-1">
        <h4 class="text-[12px] font-semibold">
          {{ _isCandidate ? t('tester.wfo.candidateResultsTitle') : t('tester.wfo.stitchedTitle') }}
        </h4>
        <div ref="_chartContainer" class="h-48 w-full" data-testid="wfo-equity"></div>
        <dl class="grid grid-cols-2 gap-x-4 gap-y-1 text-[12px] sm:grid-cols-4">
          <div>
            <dt class="text-muted">{{ t('tester.wfo.metricNet') }}</dt>
            <dd class="text-fg">
              {{ format(_record.stitched.netProfit) }} ({{
                _record.stitched.netProfitPct === null
                  ? t('tester.wfo.notAvailable')
                  : `${format(_record.stitched.netProfitPct)}%`
              }})
            </dd>
          </div>
          <div>
            <dt class="text-muted">{{ t('tester.wfo.metricTrades') }}</dt>
            <dd class="text-fg">{{ _record.stitched.closedTrades }}</dd>
          </div>
          <div>
            <dt class="text-muted">{{ t('tester.wfo.metricWinRate') }}</dt>
            <dd class="text-fg">{{ formatNullable(_record.stitched.winRatePct, 1) }}%</dd>
          </div>
          <div>
            <dt class="text-muted">{{ t('tester.wfo.metricDrawdown') }}</dt>
            <dd class="text-fg">{{ formatNullable(_record.stitched.maxDrawdown) }}</dd>
          </div>
          <div>
            <dt class="text-muted">{{ t('tester.wfo.metricProfitFactor') }}</dt>
            <dd class="text-fg">{{ formatNullable(_record.stitched.profitFactor) }}</dd>
          </div>
          <div>
            <dt class="text-muted">{{ t('tester.wfo.metricStern') }}</dt>
            <dd class="text-fg">{{ format(_record.stitched.stern, 1) }}</dd>
          </div>
          <div>
            <dt class="text-muted">{{ t('tester.wfo.metricCalmar') }}</dt>
            <dd class="text-fg">{{ formatNullable(_record.stitched.calmar) }}</dd>
          </div>
          <div>
            <dt class="text-muted">{{ t('tester.wfo.metricFunding') }}</dt>
            <dd class="text-fg">
              {{
                _record.funding.total === null
                  ? t('tester.wfo.fundingPartial', {
                      covered: _record.funding.foldsCovered,
                      total: _record.funding.foldsTotal,
                    })
                  : format(_record.funding.total)
              }}
            </dd>
          </div>
        </dl>
      </div>

      <div class="flex flex-col gap-1">
        <h4 class="text-[12px] font-semibold">{{ t('tester.wfo.staticTitle') }}</h4>
        <dl class="grid grid-cols-2 gap-x-4 gap-y-1 text-[12px] sm:grid-cols-4">
          <div>
            <dt class="text-muted">{{ t('tester.wfo.metricNet') }}</dt>
            <dd class="text-fg">
              {{ format(_record.staticResult.netProfit) }} ({{
                _record.staticResult.netProfitPct === null
                  ? t('tester.wfo.notAvailable')
                  : `${format(_record.staticResult.netProfitPct)}%`
              }})
            </dd>
          </div>
          <div>
            <dt class="text-muted">{{ t('tester.wfo.metricTrades') }}</dt>
            <dd class="text-fg">{{ _record.staticResult.closedTrades }}</dd>
          </div>
          <div>
            <dt class="text-muted">{{ t('tester.wfo.metricStern') }}</dt>
            <dd class="text-fg">{{ format(_record.staticResult.stern, 1) }}</dd>
          </div>
          <div>
            <dt class="text-muted">{{ t('tester.wfo.metricCalmar') }}</dt>
            <dd class="text-fg">{{ formatNullable(_record.staticResult.calmar) }}</dd>
          </div>
        </dl>
      </div>

      <div class="flex flex-col gap-1">
        <h4 class="text-[12px] font-semibold">
          {{ _isCandidate ? t('tester.wfo.searchRecordTitle') : t('tester.wfo.foldTableTitle') }}
        </h4>
        <div class="overflow-x-auto max-[768px]:hidden">
          <table class="min-w-full text-[11px]" data-testid="wfo-fold-table">
            <thead>
              <tr class="text-left text-muted">
                <th class="px-1 py-0.5">{{ t('tester.wfo.colFold') }}</th>
                <th class="px-1 py-0.5">{{ t('tester.wfo.colTrainWindow') }}</th>
                <th class="px-1 py-0.5">{{ t('tester.wfo.colOosWindow') }}</th>
                <th class="px-1 py-0.5">{{ t('tester.wfo.colWinner') }}</th>
                <th class="px-1 py-0.5">{{ t('tester.wfo.colTrainScore') }}</th>
                <th class="px-1 py-0.5">{{ t('tester.wfo.colGate') }}</th>
                <th class="px-1 py-0.5">{{ t('tester.wfo.colOosNet') }}</th>
                <th class="px-1 py-0.5">{{ t('tester.wfo.colOosTrades') }}</th>
                <th class="px-1 py-0.5">{{ t('tester.wfo.colOosDrawdown') }}</th>
                <th class="px-1 py-0.5">{{ t('tester.wfo.colOosStern') }}</th>
                <th class="px-1 py-0.5">{{ t('tester.wfo.colOosCalmar') }}</th>
                <th class="px-1 py-0.5">{{ t('tester.wfo.colFunding') }}</th>
                <th class="px-1 py-0.5">{{ t('tester.wfo.colFlags') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="fold in _record.folds"
                :key="fold.index"
                class="border-t border-border align-top"
              >
                <td class="px-1 py-0.5">{{ fold.index + 1 }}</td>
                <td class="px-1 py-0.5 whitespace-nowrap">
                  {{ formatIsoMinute(fold.trainStartMs) }} – {{ formatIsoMinute(fold.trainEndMs) }}
                </td>
                <td class="px-1 py-0.5 whitespace-nowrap">
                  {{ formatIsoMinute(fold.oosStartMs) }} – {{ formatIsoMinute(fold.oosEndMs) }}
                </td>
                <td class="px-1 py-0.5">{{ winnerLabel(fold) }}</td>
                <td class="px-1 py-0.5 text-muted">{{ formatNullable(fold.trainScore, 1) }}</td>
                <td class="px-1 py-0.5">{{ gateLabel(fold) }}</td>
                <td class="px-1 py-0.5">{{ fold.oos ? format(fold.oos.netProfit) : '—' }}</td>
                <td class="px-1 py-0.5">{{ fold.oos ? fold.oos.closedTrades : '—' }}</td>
                <td class="px-1 py-0.5">
                  {{ fold.oos ? formatNullable(fold.oos.maxDrawdown) : '—' }}
                </td>
                <td class="px-1 py-0.5">{{ fold.oos ? format(fold.oos.stern, 1) : '—' }}</td>
                <td class="px-1 py-0.5">{{ fold.oos ? formatNullable(fold.oos.calmar) : '—' }}</td>
                <td class="px-1 py-0.5">{{ formatNullable(fold.funding) }}</td>
                <td class="px-1 py-0.5">{{ foldFlags(fold) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <!-- The fold table's thirteen columns cannot fit a phone
             without sideways scrolling, so the phone reads the same
             record as one card per fold: window, winner and the
             out-of-sample numbers stacked. The table above stays
             the wider layouts' rendering of the same data. -->
        <div class="flex flex-col gap-2 min-[769px]:hidden" data-testid="wfo-fold-cards">
          <article
            v-for="fold in _record.folds"
            :key="fold.index"
            class="flex flex-col gap-1 rounded-md border border-border bg-surface-muted p-2 text-[12px]"
          >
            <p class="flex items-baseline justify-between gap-2">
              <span class="font-semibold">
                {{ t('tester.wfo.colFold') }} {{ fold.index + 1 }}
              </span>
              <span class="text-muted">{{ gateLabel(fold) }}</span>
            </p>
            <p class="text-muted">
              {{ t('tester.wfo.colOosWindow') }}: {{ formatIsoMinute(fold.oosStartMs) }} –
              {{ formatIsoMinute(fold.oosEndMs) }}
            </p>
            <p>
              <span class="text-muted">{{ t('tester.wfo.colWinner') }}:</span>
              {{ winnerLabel(fold) }}
            </p>
            <dl class="grid grid-cols-2 gap-x-3 gap-y-0.5">
              <div class="flex justify-between gap-2">
                <dt class="text-muted">{{ t('tester.wfo.colOosNet') }}</dt>
                <dd>{{ fold.oos ? format(fold.oos.netProfit) : '—' }}</dd>
              </div>
              <div class="flex justify-between gap-2">
                <dt class="text-muted">{{ t('tester.wfo.colOosTrades') }}</dt>
                <dd>{{ fold.oos ? fold.oos.closedTrades : '—' }}</dd>
              </div>
              <div class="flex justify-between gap-2">
                <dt class="text-muted">{{ t('tester.wfo.colOosDrawdown') }}</dt>
                <dd>{{ fold.oos ? formatNullable(fold.oos.maxDrawdown) : '—' }}</dd>
              </div>
              <div class="flex justify-between gap-2">
                <dt class="text-muted">{{ t('tester.wfo.colOosStern') }}</dt>
                <dd>{{ fold.oos ? format(fold.oos.stern, 1) : '—' }}</dd>
              </div>
              <div class="flex justify-between gap-2">
                <dt class="text-muted">{{ t('tester.wfo.colOosCalmar') }}</dt>
                <dd>{{ fold.oos ? formatNullable(fold.oos.calmar) : '—' }}</dd>
              </div>
              <div class="flex justify-between gap-2">
                <dt class="text-muted">{{ t('tester.wfo.colFunding') }}</dt>
                <dd>{{ formatNullable(fold.funding) }}</dd>
              </div>
            </dl>
            <p class="text-muted">
              {{ t('tester.wfo.colTrainScore') }}: {{ formatNullable(fold.trainScore, 1) }}
              <template v-if="foldFlags(fold)"> · {{ foldFlags(fold) }}</template>
            </p>
          </article>
        </div>
      </div>

      <div v-if="_curves.length > 0" class="flex flex-col gap-1" data-testid="wfo-convergence">
        <h4 class="text-[12px] font-semibold">{{ t('tester.wfo.convergenceTitle') }}</h4>
        <div
          v-for="fold in _curves"
          :key="fold.index"
          class="flex flex-wrap items-center gap-2 text-[11px] text-muted"
        >
          <span>{{ t('tester.wfo.colFold') }} {{ fold.index + 1 }}</span>
          <svg
            viewBox="0 0 120 28"
            class="h-7 w-[120px] shrink-0 text-accent"
            role="img"
            :aria-label="t('tester.wfo.convergenceTitle')"
          >
            <polyline
              :points="curvePoints(fold.curve ?? [])"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
            />
          </svg>
          <span>
            {{ fold.candidateCount }} · {{ t('tester.wfo.colTrainScore') }}:
            {{ formatNullable(fold.trainScore, 1) }}
          </span>
        </div>
      </div>

      <div v-if="_stability.length > 0" class="flex flex-col gap-0.5">
        <h4 class="text-[12px] font-semibold">{{ t('tester.wfo.stabilityTitle') }}</h4>
        <p v-for="entry in _stability" :key="entry.inputId" class="text-[11px] text-muted">
          {{
            t('tester.wfo.stabilityLine', {
              title: titleOf(entry.inputId),
              entries: stabilityEntries(entry.entries),
              share: `${Math.round(entry.modalShare * 100)}%`,
            })
          }}
        </p>
      </div>

      <div class="flex flex-col gap-0.5">
        <h4 class="text-[12px] font-semibold">{{ t('tester.wfo.disclosureTitle') }}</h4>
        <p v-for="line in _disclosure" :key="line" class="text-[11px] text-muted">{{ line }}</p>
      </div>

      <div class="flex flex-wrap gap-2">
        <button
          v-if="_isCandidate"
          type="button"
          class="flex min-h-8 items-center gap-1 rounded border border-accent px-2 py-1 text-[12px] text-fg outline-none focus:border-accent"
          data-testid="wfo-validate"
          @click="validateWithWfo"
        >
          <PhSteps :size="14" aria-hidden="true" />
          <span>{{ t('tester.wfo.validateButton') }}</span>
        </button>
        <button
          type="button"
          class="flex min-h-8 items-center gap-1 rounded border border-border px-2 py-1 text-[12px] text-muted outline-none focus:border-accent"
          data-testid="wfo-export"
          @click="exportCsv"
        >
          <PhFileCsv :size="14" aria-hidden="true" />
          <span>{{ t('tester.wfo.exportCsv') }}</span>
        </button>
        <button
          type="button"
          class="flex min-h-8 items-center rounded border border-border px-2 py-1 text-[12px] text-muted outline-none focus:border-accent"
          @click="newRun"
        >
          <span>{{ t('tester.wfo.newRunButton') }}</span>
        </button>
      </div>
    </template>
  </section>
</template>
