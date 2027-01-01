<script setup lang="ts">
import { PhArrowLeft, PhFileCsv, PhPause, PhPlay, PhSteps, PhTrash, PhX } from '@phosphor-icons/vue'
import {
  AreaSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts'
import { ok, type Result } from 'super-result'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { fundingHistoryResponseSchema, type FundingRatePoint } from '@dachart/shared/api-types.js'
import type { CandleSource } from '@dachart/shared/candle-schemas.js'
import { type FundingRange } from '@dachart/shared/funding-range.interface.js'
import type { PineInputValue } from '@dachart/shared/pine.js'
import { type PineCandle } from '@dachart/shared/pine-candle.interface.js'
import { type PineInputView } from '@dachart/shared/pine-input-view.interface.js'
import { type PinePropertyView } from '@dachart/shared/pine-property-view.interface.js'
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
  wfoConfigHash,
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
import { type WfoJobCheckpoint } from '@dachart/shared/wfo-job-checkpoint.interface.js'
import { type WfoJobProgress } from '@dachart/shared/wfo-job-progress.interface.js'
import { type WfoJobRecord } from '@dachart/shared/wfo-job-record.interface.js'
import { type WfoRunRecord } from '@dachart/shared/wfo-run-record.interface.js'
import { type WfoScoredCandidate } from '@dachart/shared/wfo-scored-candidate.interface.js'
import { ANALYTICS_EVENT, trackAnalyticsEvent } from '../analytics'
import { getJson } from '../api/http-client'
import { applyChartTheme, chartThemeFor } from '../utils/chart/chart-theme'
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
import { type WfoDimDraft } from '../pine/wfo-dim-draft.interface.js'
import { type WfoFitAdjustment } from '../pine/wfo-fit-adjustment.interface.js'
import { buildWfoCsv, formatWfoValue, wfoDisclosureLines } from '../pine/wfo-export'
import { WfoPool, wfoPoolSize } from '../pine/wfo-pool'
import { acquireWfoJob, releaseWfoJob, type WfoActiveJob } from '../pine/wfo-active-jobs'
import {
  applyTargetForRecord,
  betterScoredCandidate,
  hasCustomInputValues,
  hasCustomOverrides,
  liveBestUpdate,
  type WfoApplyRequest,
} from '../pine/wfo-apply'
import { type WfoRunHooks } from '../pine/wfo-run-hooks.interface.js'
import {
  attachWfoFunding,
  runBooleanPair,
  runSingleWindow,
  runWalkForward,
} from '../pine/wfo-runner'
import { type WfoDurability } from '../pine/wfo-durability.interface.js'
import { type WfoJobEntry } from '../pine/wfo-job-entry.interface.js'
import { type WfoPauseFlag } from '../pine/wfo-pause-flag.interface.js'
import { type WfoProgress } from '../pine/wfo-progress.interface.js'
import { type WfoRunContext } from '../pine/wfo-run-context.interface.js'
import {
  deleteWfoJob,
  deleteWfoResult,
  listWfoJobs,
  listWfoResults,
  loadWfoResult,
  saveWfoJob,
  saveWfoJobProgress,
  saveWfoResult,
} from '../pine/wfo-store'
import { useAuthStore } from '../stores/auth-store'
import { useParamSetsStore } from '../stores/param-sets-store'
import { useSettingsStore } from '../stores/settings-store'
import { type ParamSetRunView } from '@dachart/shared/param-set-run-view.interface.js'
import { type ParamSetView } from '@dachart/shared/param-set-view.interface.js'
import { sha256Hex } from '@dachart/shared/wfo.js'
import {
  appliedFromRun,
  appliedFromSet,
  namedSetRequestFromTrial,
  paramRunFromRecord,
} from '../pine/param-set-history'
import { type WfoPersistedTrial } from '@dachart/shared/wfo-persisted-trial.interface.js'
import { reconstructTrialInputs, toPersistedTrialList } from '../pine/wfo-trial-retention'
import DensityToggle from './density-toggle.vue'
import FieldHelp from './field-help.vue'
import OptimiserBestCard from './optimiser-best-card.vue'
import OptimiserJobsColumn from './optimiser-jobs-column.vue'
import OptimiserViewToggle from './optimiser-view-toggle.vue'
import ParameterMap from './parameter-map.vue'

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
  /** The layout key of the script instance this panel optimises:
   * a job stores it, the store admits one active job per instance,
   * and a returning panel recognises its own instance's job by it. */
  instanceKey?: string | undefined
  heading?: string | undefined
  initialConfig?: WfoConfig | undefined
  storedSummary?: WfoResultSummary | undefined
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
const paramSets = useParamSetsStore()
const settings = useSettingsStore()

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

/**
 * The preset a tap last applied, held only until the axes are
 * touched by hand. A preset tap changes no visible control near
 * the tap itself (it flips two selects further down and renames
 * the Start button below the fold), so without a line under the
 * chips the tap reads as a dead button on a phone — a user
 * reported exactly that. The notice names what was applied and
 * carries its own Start button, so the next action sits where
 * the tap happened.
 */
const _presetNotice = ref<WfoPreset | undefined>(undefined)

function applyPreset(preset: WfoPreset): void {
  const axes = axesForPreset(preset)
  if (axes === undefined) {
    return
  }
  _validation.value = axes.validation
  _search.value = axes.search
  _presetNotice.value = preset
  trackAnalyticsEvent(ANALYTICS_EVENT.wfoPresetApplied, { preset })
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
 * "New" is the landing tab: entering this panel means starting
 * work, so the new-run form is the entry state and the stored
 * runs wait one click away under "Runs" (Simon's decision,
 * 2027-01-01 — landing on the stored list cost an extra click
 * on every entry). Only the initial state is pinned here;
 * in-session tab switches behave as before.
 */
const _setupTab = ref<SetupTab>('new')
const _progress = ref<WfoProgress | undefined>(undefined)
const _progressPercent = computed(() => {
  const progress = _progress.value
  if (progress === undefined || progress.foldsTotal <= 0) {
    return 0
  }
  return Math.min(100, Math.round((progress.foldsCompleted / progress.foldsTotal) * 100))
})
/** The running fold's trial position as a bar fraction: trials
 * done over the fold search's planned total. Zero whenever the
 * total is unknown — the bar only renders beside a known one. */
const _trialPercent = computed(() => {
  const progress = _progress.value
  if (
    progress === undefined ||
    progress.foldTrials === undefined ||
    progress.foldTrialsTotal === undefined ||
    progress.foldTrialsTotal <= 0
  ) {
    return 0
  }
  return Math.min(100, Math.round((progress.foldTrials / progress.foldTrialsTotal) * 100))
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
/** The running fold's scored candidates, kept whole for the
 * parameter map: the map reads this in-session set (never the
 * capped stored list), flushed in batches so a fast search cannot
 * re-render the views per candidate. */
const _liveScored: WfoScoredCandidate[] = []
const _liveTrials = ref<readonly WfoPersistedTrial[]>([])
let _liveFlushTimer: number | undefined

function flushLiveTrials(): void {
  _liveFlushTimer = undefined
  _liveTrials.value = toPersistedTrialList(_liveScored)
}

function noteLiveScored(entry: WfoScoredCandidate): void {
  _liveScored.push(entry)
  if (_liveFlushTimer === undefined) {
    _liveFlushTimer = window.setTimeout(flushLiveTrials, 250)
  }
}
let _activeJob: WfoActiveJob | undefined
/** The last fold whose winner the live-apply stream wrote to
 * the instance's settings during this walk-forward run: the
 * settle's note names it when the final fold produced no
 * winner of its own. */
const _appliedFoldIndex = ref<number | undefined>(undefined)
const _stored = ref<readonly WfoRunRecord[]>([])
const _jobs = ref<readonly WfoJobEntry[]>([])
/** The job this panel is executing right now, if any. A job that
 * exists only in the store (the page reloaded, the panel was
 * closed) is dormant: listed, resumable, never silently running. */
const _activeStoredJob = ref<WfoJobRecord | undefined>(undefined)
let _pool: WfoPool | undefined
let _cancelFlag: { cancelled: boolean } | undefined
let _pauseFlag: WfoPauseFlag | undefined
/** Set by the unmount path before it terminates the pool: once
 * this panel is gone, the execution it started must not settle
 * its job — the job belongs to the durable store, not to this
 * component (see the guard in executeJob). */
let _unmounted = false

/** The instance key jobs are stored under: the layout's own key
 * for this script instance when the tester hands one down, else
 * the script-and-market identity (the same strategy on the same
 * market is one optimisation target however it was opened). */
const _instanceKey = computed(
  () => props.instanceKey ?? `${props.symbol}|${props.pineTimeframe}|${props.source}`,
)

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

/** A job's own context, rebuilt from its record: a resumed job
 * runs on the snapshot it started with — its script, its inputs,
 * its stored candle window — never on whatever the chart shows
 * by the time the user comes back. */
function jobContext(job: WfoJobRecord): WfoRunContext {
  const context = job.context
  return {
    source: context.source,
    symbol: context.symbol,
    timeframe: context.timeframe,
    appTimeframe: context.appTimeframe,
    candles: job.candles,
    baseInputs: context.baseInputs,
    properties: context.properties,
    config: context.config,
    initialCapital: context.initialCapital,
    strategyTitle: context.strategyTitle,
    dataSource: context.dataSource,
    poolSize: context.poolSize,
  }
}

/** Funding attaches only to a job of this panel's own strategy:
 * the funding path is built from this panel's symbol, so attaching
 * it to a foreign job's record would price the wrong market. */
function jobMatchesPanel(job: WfoJobRecord): boolean {
  return job.context.instanceKey === _instanceKey.value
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
 * Execute a job: fresh, resumed or winding down, every run goes
 * through here so the durability wiring exists exactly once. The
 * job record was written before the first evaluation; each
 * checkpoint rewrites its progress sidecar (writes are chained —
 * IndexedDB puts of the same record must not land out of order);
 * completion converts the job into a stored result and deletes
 * it, so a run is a job while it is in flight and a result once
 * it is done, never both.
 */
/** The session claim for a job, built in one place: executeJob
 * acquires it on entry, and startRun acquires it earlier still —
 * before its first layout write (see there). */
function claimForJob(job: WfoJobRecord): Result<WfoActiveJob, WfoActiveJob> {
  const axes = resolveWfoAxes(job.context.config)
  return acquireWfoJob({
    instanceKey: job.context.instanceKey,
    jobId: `${job.context.instanceKey}#${Date.now()}`,
    label: t('tester.wfo.jobLabel', {
      title: job.context.strategyTitle || job.context.symbol,
      validation: validationLabel(axes.validation),
      search: searchLabel(axes.search),
    }),
    startedAtMs: Date.now(),
  })
}

async function executeJob(
  job: WfoJobRecord,
  progress: WfoJobProgress | undefined,
  options: {
    readonly cancelPreset: boolean
    readonly fresh: boolean
    readonly claim?: WfoActiveJob | undefined
  },
): Promise<void> {
  // The session claim and the durable store are two halves of
  // the one-active-job rule, composed here: the claim (the
  // optimiser train's registry) guards this session — it also
  // covers a run whose durable write failed — and the store
  // enforces the same instanceKey across sessions. A job whose
  // instance is already claimed in this session never starts
  // twice.
  const axes = resolveWfoAxes(job.context.config)
  const claim = options.claim !== undefined ? ok(options.claim) : claimForJob(job)
  if (!claim.ok) {
    _jobBlockedNote.value = t('tester.wfo.jobBlockedNote', { job: claim.error.label })
    return
  }
  _activeJob = claim.value
  try {
    _activeStoredJob.value = job
    _runError.value = undefined
    _runInfo.value = undefined
    _appliedNote.value = undefined
    _jobBlockedNote.value = undefined
    // The best-so-far the live stream tracks: seeded from the
    // checkpoint being resumed (those candidates were applied
    // live when they were first scored), then tracked through
    // the scored hook below. The last fold whose winner was
    // applied is seeded the same way, so a resumed run's settle
    // note still names the fold the settings carry.
    _bestSoFar.value = undefined
    _liveScored.length = 0
    for (const entry of progress?.checkpoint.currentFoldScored ?? []) {
      _bestSoFar.value = betterScoredCandidate(_bestSoFar.value, entry)
      _liveScored.push(entry)
    }
    flushLiveTrials()
    _appliedFoldIndex.value = undefined
    for (const fold of progress?.checkpoint.folds ?? []) {
      if (fold.winnerInputs !== null) {
        _appliedFoldIndex.value = fold.index
      }
    }
    _view.value = 'running'
    _progress.value = undefined
    _pool = new WfoPool(job.context.poolSize)
    _cancelFlag = { cancelled: options.cancelPreset }
    _pauseFlag = { requested: false }
    let lastProgress: WfoProgress | undefined
    let writeChain: Promise<void> = Promise.resolve()
    const durability: WfoDurability = {
      resume: progress?.checkpoint,
      elapsedBaseMs: progress?.elapsedMs ?? 0,
      pauseFlag: _pauseFlag,
      onCheckpoint: (checkpoint: WfoJobCheckpoint) => {
        const entry: WfoJobProgress = {
          jobId: job.jobId,
          updatedAtMs: Date.now(),
          elapsedMs: lastProgress?.elapsedMs ?? progress?.elapsedMs ?? 0,
          foldsCompleted: lastProgress?.foldsCompleted ?? checkpoint.folds.length,
          foldsTotal: lastProgress?.foldsTotal ?? 0,
          candidatesCompleted: lastProgress?.candidatesCompleted ?? checkpoint.evaluationsDone,
          candidatesTotal: lastProgress?.candidatesTotal ?? 0,
          bestScore: lastProgress?.bestScore ?? null,
          foldTrials: lastProgress?.foldTrials ?? null,
          foldTrialsTotal: lastProgress?.foldTrialsTotal ?? null,
          checkpoint,
        }
        writeChain = writeChain.then(() => saveWfoJobProgress(entry))
      },
    }
    // The optimiser's live hooks: a single-window search previews
    // each trial on the chart (walk-forward gets none — it takes
    // too long to watch combinations, Simon 2026-12-31), and the
    // live-apply stream rides the same hooks (Simon's rule,
    // 2026-12-31): a single-window search applies every new best
    // the moment it is scored, a walk-forward run applies each
    // fold's winner the moment that fold completes — so at any
    // moment, including at the settle, the instance's settings
    // already carry the best configuration found so far.
    const hooks: WfoRunHooks = {
      onTrialStart: (_foldIndex, candidate) => {
        if (axes.validation === 'single-window' && jobMatchesPanel(job)) {
          emit('previewInputs', candidate.inputs)
        }
      },
      onCandidateScored: (_foldIndex, entry) => {
        noteLiveScored(entry)
        const update = liveBestUpdate(_bestSoFar.value, entry)
        _bestSoFar.value = update.best
        if (update.isNewBest && axes.validation === 'single-window' && jobMatchesPanel(job)) {
          emitApply({
            inputs: entry.candidate.inputs,
            validation: 'single-window',
            trigger: 'new_best',
          })
        }
      },
      onFoldWinner: (foldIndex, inputs) => {
        if (!jobMatchesPanel(job)) {
          return
        }
        _appliedFoldIndex.value = foldIndex
        emitApply({ inputs, validation: 'walk-forward', trigger: 'new_best', foldIndex })
      },
    }
    const runner = axes.validation === 'single-window' ? runSingleWindow : runWalkForward
    const outcome = await runner(
      jobContext(job),
      _pool,
      (next: WfoProgress) => {
        lastProgress = next
        _progress.value = next
      },
      _cancelFlag,
      hooks,
      durability,
    )
    await writeChain
    if (_unmounted) {
      // The panel unmounted mid-run (the tester subtree remounted
      // under it — the guest save prompt's appearance does exactly
      // that — or the user navigated away): the unmount path
      // already terminated the pool, so the outcome above is the
      // pool-stopped failure, not a verdict on this run. Nothing
      // settles here: no result conversion, no deletion, no error
      // note. The job keeps its last checkpoint and its running
      // status in the store, and the next mount resumes it from
      // that checkpoint like any interrupted run — an explicit
      // user Cancel stays the only termination path, and it needs
      // no help from here (cancelRun persisted its own cancelled
      // mark, which the next mount finalises). A pause the user
      // asked for just before the unmount is honoured, so the job
      // waits paused instead of resuming unasked.
      if (_pauseFlag?.requested) {
        await saveWfoJob({ ...job, status: 'paused', updatedAtMs: Date.now() })
      }
      return
    }
    _pool.terminate()
    _pool = undefined
    _activeStoredJob.value = undefined
    if (!('ok' in outcome)) {
      // Checkpoint-pause: the job holds at its final checkpoint.
      await saveWfoJob({ ...job, status: 'paused', updatedAtMs: Date.now() })
      _jobs.value = await listWfoJobs()
      _setupTab.value = 'runs'
      _view.value = 'setup'
      return
    }
    if (!outcome.ok) {
      _setupTab.value = options.fresh ? 'new' : 'runs'
      _view.value = 'setup'
      if (options.fresh) {
        // A run that failed before it accumulated anything leaves
        // no job behind; a resumed or winding-down job keeps its
        // checkpoint — its accumulated folds are not discarded for
        // an error a later attempt may not hit.
        await deleteWfoJob(job.jobId)
      }
      _jobs.value = await listWfoJobs()
      // The runner's own cancelled verdict counts beside the
      // flag: a cancel landing at the finish boundary settles
      // the run as cancelled from inside the runner, and the
      // settle here must read that outcome the same way
      // whichever step noticed first.
      const wasCancelled = _cancelFlag.cancelled || outcome.error.kind === 'cancelled'
      if (!wasCancelled) {
        _runError.value =
          outcome.error.kind === 'too-short'
            ? t('tester.wfo.tooShort', {
                span: outcome.error.spanMonths,
                min: job.context.config.minTrainMonths,
                needed: outcome.error.neededMonths,
              })
            : outcome.error.kind === 'probe-failed'
              ? t('tester.wfo.probeFailed', { message: outcome.error.message })
              : t('tester.wfo.auditNoDimensions')
      } else if (jobMatchesPanel(job)) {
        noteCancelledWithoutRecord(job.context.config)
      }
      return
    }
    let record = outcome.value
    if (jobMatchesPanel(job)) {
      record = await attachFunding(record)
    }
    _record.value = record
    await saveWfoResult(record)
    // The winner joins the account's run history, so the stand
    // survives this device; a cancelled or winner-less run stores
    // nothing (paramRunFromRecord decides).
    const runRequest = paramRunFromRecord(record)
    if (runRequest !== undefined) {
      void paramSets.recordRun(runRequest)
    }
    await deleteWfoJob(job.jobId)
    _stored.value = await listWfoResults()
    _jobs.value = await listWfoJobs()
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
    if (jobMatchesPanel(job)) {
      noteFromRecord(record, _cancelFlag.cancelled ? 'cancelled' : 'finished')
    }
    _view.value = 'results'
  } finally {
    releaseWfoJob(claim.value.jobId)
    if (_activeJob?.jobId === claim.value.jobId) {
      _activeJob = undefined
    }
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

// ── Parameter sets: the account's run history and named sets ────
//
// The script's identity is its source hash — the same key the
// history is stored under — resolved once on mount. The history
// itself lives in the param-sets store (account state); this
// panel only reads it for its script and feeds finished runs up.

const _scriptKey = ref<string | undefined>(undefined)

const _historyRuns = computed<readonly ParamSetRunView[]>(() =>
  _scriptKey.value === undefined ? [] : (paramSets.forScript(_scriptKey.value)?.runs ?? []),
)

const _namedSets = computed<readonly ParamSetView[]>(() =>
  _scriptKey.value === undefined ? [] : (paramSets.forScript(_scriptKey.value)?.sets ?? []),
)

/** One history entry's origin line: run kind, symbol, timeframe,
 * score and the run's date — the label the mockups fix. */
function paramSetOriginLine(entry: {
  symbol: string
  timeframe: string
  scoreKind: 'stern' | 'calmar'
  score: number | null
  closedTrades: number | null
  runAtMs: number
}): string {
  const parts = [entry.symbol, entry.timeframe]
  if (entry.score !== null) {
    parts.push(
      `${entry.scoreKind.toUpperCase()} ${formatNumber(entry.score, { maximumFractionDigits: 1 })}`,
    )
  }
  if (entry.closedTrades !== null) {
    parts.push(t('tester.wfo.paramSets.tradesSuffix', { count: entry.closedTrades }))
  }
  parts.push(formatIsoMinute(entry.runAtMs))
  return parts.join(' · ')
}

/**
 * Apply a stored set to the chart's script: the same emit the
 * live stream uses, so the chart writes it into the instance and
 * re-runs exactly like a fresh winner — plus the applied mark,
 * so the settings sheet can show where the stand came from.
 */
function applyParamSet(entry: ParamSetRunView | ParamSetView, kind: 'run' | 'named'): void {
  const isRun = 'runType' in entry
  const validation: WfoValidation =
    isRun && entry.runType === 'walk-forward' ? 'walk-forward' : 'single-window'
  emitApply({ inputs: entry.inputs, validation, trigger: 'new_best' })
  if (props.instanceKey !== undefined) {
    paramSets.markApplied(props.instanceKey, isRun ? appliedFromRun(entry) : appliedFromSet(entry))
  }
  trackAnalyticsEvent(ANALYTICS_EVENT.paramSetApplied, { source: kind })
}

// "Save as set": the name form's draft, opened from a top-sets
// row of the record on screen; the save writes through the store
// and the set joins the named list above the history.
const _saveSetDraft = ref<{ trial: WfoPersistedTrial; name: string } | undefined>(undefined)
const _saveSetFailed = ref(false)

function startSaveSet(trial: WfoPersistedTrial): void {
  _saveSetFailed.value = false
  _saveSetDraft.value = { trial, name: '' }
}

function cancelSaveSet(): void {
  _saveSetDraft.value = undefined
}

async function confirmSaveSet(): Promise<void> {
  const draft = _saveSetDraft.value
  const record = _record.value
  if (draft === undefined || record === undefined || draft.name.trim().length === 0) {
    return
  }
  const request = namedSetRequestFromTrial(record, draft.trial, draft.name.trim())
  if (request === undefined) {
    _saveSetFailed.value = true
    return
  }
  const saved = await paramSets.saveNamed(request)
  if (!saved) {
    _saveSetFailed.value = true
    return
  }
  trackAnalyticsEvent(ANALYTICS_EVENT.paramSetSaved)
  _saveSetDraft.value = undefined
}

// Rename and delete for named sets, inline in the list: the
// rename form replaces the row's label while it is open.
const _renamingSetId = ref<string | undefined>(undefined)
const _renameDraft = ref('')

function startRenameSet(entry: ParamSetView): void {
  _renamingSetId.value = entry.id
  _renameDraft.value = entry.name
}

function cancelRenameSet(): void {
  _renamingSetId.value = undefined
}

async function confirmRenameSet(entry: ParamSetView): Promise<void> {
  const name = _renameDraft.value.trim()
  if (name.length === 0 || _scriptKey.value === undefined) {
    return
  }
  const renamed = await paramSets.renameSet(_scriptKey.value, entry.id, name)
  if (renamed) {
    trackAnalyticsEvent(ANALYTICS_EVENT.paramSetRenamed)
    _renamingSetId.value = undefined
  }
}

async function deleteNamedSet(entry: ParamSetView): Promise<void> {
  if (_scriptKey.value === undefined) {
    return
  }
  const deleted = await paramSets.deleteSet(_scriptKey.value, entry.id)
  if (deleted) {
    trackAnalyticsEvent(ANALYTICS_EVENT.paramSetDeleted)
  }
}

/** Whether the record on screen is a single-window (quick search)
 * run: the only kind the parameter map may draw (spec §6). */
const _recordIsSingleWindow = computed(
  () =>
    _record.value !== undefined &&
    resolveWfoAxes(_record.value.config).validation === 'single-window',
)

const _runningIsSingleWindow = computed(() => {
  const job = _activeStoredJob.value
  return job !== undefined && resolveWfoAxes(job.context.config).validation === 'single-window'
})

/** The trials the map draws: the live in-session set while a run
 * streams, the stored fold's trials once a record is on screen. */
const _mapTrials = computed<readonly WfoPersistedTrial[]>(() => {
  if (_view.value === 'running') {
    return _liveTrials.value
  }
  const fold = _record.value?.folds[0]
  return fold?.trials ?? []
})

const _mapDimensions = computed(() => {
  if (_view.value === 'running') {
    return _activeStoredJob.value?.context.config.dimensions ?? []
  }
  return _record.value?.config.dimensions ?? []
})

const _bestCardCandidate = computed<WfoScoredCandidate | undefined>(() => {
  if (_view.value === 'running') {
    return _bestSoFar.value
  }
  const fold = _record.value?.folds[0]
  if (_record.value === undefined || fold === undefined || fold.winnerInputs === null) {
    return undefined
  }
  // The winner's own trial metrics, matched by its varied values:
  // for a single-window record the stitched summary IS the winner's
  // re-run, but a walk-forward record's winner card reads its fold
  // winner, whose metrics live on its trial.
  const winnerTrial = fold.trials?.find(
    (trial) => JSON.stringify(trial.varied) === JSON.stringify(fold.winnerVaried),
  )
  return {
    candidate: { varied: fold.winnerVaried, inputs: fold.winnerInputs, tuple: [] },
    score: fold.trainScore ?? undefined,
    closedTrades: winnerTrial?.metrics?.closedTrades ?? _record.value.stitched.closedTrades,
    errored: false,
    metrics: winnerTrial?.metrics ?? _record.value.stitched,
  }
})

function applyBestFromCard(): void {
  const record = _record.value
  if (record === undefined) {
    return
  }
  const target = applyTargetForRecord(record)
  if (target === undefined) {
    return
  }
  emitApply({
    inputs: target.inputs,
    validation: resolveWfoAxes(record.config).validation,
    trigger: 'new_best',
    ...(target.foldIndex !== undefined ? { foldIndex: target.foldIndex } : {}),
  })
}

function applyTrialFromMap(trial: WfoPersistedTrial): void {
  const record = _record.value
  const baseInputs = record?.baseInputs ?? _activeStoredJob.value?.context.baseInputs
  if (baseInputs === undefined) {
    return
  }
  emitApply({
    inputs: reconstructTrialInputs(baseInputs, trial),
    validation: 'single-window',
    trigger: 'new_best',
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

/** A plain-data copy of a schema-pure value. The assembled
 * config carries references into reactive state (a stored
 * config's exclusions and properties reference are carried
 * through by reference), and structured storage cannot clone
 * reactive proxies — a job built from the raw config would be
 * refused by IndexedDB and silently never become durable. The
 * JSON round trip is the reliable de-proxying copy for data
 * that is JSON-shaped by schema, as a WFO config is. */
function plainData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

async function startRun(): Promise<void> {
  const config = assembleConfig()
  const first = props.candles[0]
  const last = props.candles[props.candles.length - 1]
  const configHash = await wfoConfigHash(config, {
    scriptSource: props.source,
    symbol: props.symbol,
    timeframe: props.pineTimeframe,
    firstBarMs: first?.time ?? 0,
    lastBarMs: last?.time ?? 0,
    barCount: props.candles.length,
  })
  const now = Date.now()
  // The job record is the run, written before its first
  // evaluation: source, inputs and the candle window ride along
  // as plain copies (props arrive as reactive proxies, which
  // structured storage cannot clone), so a later visit rebuilds
  // exactly this run from the record alone.
  const job: WfoJobRecord = {
    jobId: configHash,
    configHash,
    status: 'running',
    createdAtMs: now,
    updatedAtMs: now,
    context: {
      instanceKey: _instanceKey.value,
      source: props.source,
      symbol: props.symbol,
      timeframe: props.pineTimeframe,
      appTimeframe: props.timeframe,
      baseInputs: { ..._baseInputs.value },
      properties: toPropertyOverrideRecord(props.propertiesOverrides ?? {}),
      config: plainData(config),
      initialCapital: _initialCapital.value,
      strategyTitle: props.heading ?? '',
      dataSource: props.candleSource ?? '',
      poolSize: wfoPoolSize(),
      dataStartMs: first?.time ?? 0,
      dataEndMs: last?.time ?? 0,
      barCount: props.candles.length,
    },
    candles: props.candles.map((candle) => ({ ...candle })),
  }
  // The session claim is taken BEFORE the config write below
  // lands in the layout: that write's autosave is a guest save
  // like any other, and the save prompt defers to an active job.
  // With the claim already held, the prompt waits for this run
  // instead of firing on the run's first save and remounting the
  // tester subtree under the panel (production, 2026-12-31).
  // executeJob receives the claim instead of acquiring a second
  // one; a claim that failed (another job holds the instance)
  // changes nothing — the store check below and executeJob's own
  // guard report it exactly as before.
  const preClaim = claimForJob(job)
  emit('configChange', config)
  const saved = await saveWfoJob(job)
  if (!saved.ok && saved.error.kind === 'instance-busy') {
    if (preClaim.ok) {
      releaseWfoJob(preClaim.value.jobId)
    }
    // One active job per instance: the store refused because a
    // job for this strategy is already active. It is listed under
    // Runs — that job is the one the user means.
    _runError.value = t('tester.wfo.jobInstanceBusy')
    _jobs.value = await listWfoJobs()
    _setupTab.value = 'runs'
    _view.value = 'setup'
    return
  }
  // A storage failure (saved.error.kind === 'storage-failed')
  // degrades this run to the old behaviour — it runs, it is just
  // not durable — instead of refusing a run the user asked for.
  await executeJob(job, undefined, {
    cancelPreset: false,
    fresh: true,
    claim: preClaim.ok ? preClaim.value : undefined,
  })
}

function cancelRun(): void {
  trackAnalyticsEvent(ANALYTICS_EVENT.jobCancel)
  if (_cancelFlag) {
    _cancelFlag.cancelled = true
  }
  _pool?.terminate()
  const job = _activeStoredJob.value
  if (job !== undefined && job.status !== 'cancelled') {
    // The mark is what survives if the page dies before the
    // runner returns its cancelled record: the job then waits in
    // the list as a wind-down to finalise, not as work to resume.
    void saveWfoJob({ ...job, status: 'cancelled', updatedAtMs: Date.now() })
  }
}

function pauseRun(): void {
  trackAnalyticsEvent(ANALYTICS_EVENT.jobPause)
  if (_pauseFlag) {
    _pauseFlag.requested = true
  }
}

/** Resume a dormant job from its list row (or, on mount, this
 * instance's own): a paused job first goes back to 'running',
 * then the runner continues from its checkpoint. */
async function resumeJob(entry: WfoJobEntry, automatic: boolean): Promise<void> {
  if (_activeStoredJob.value !== undefined) {
    return
  }
  if (automatic) {
    trackAnalyticsEvent(ANALYTICS_EVENT.wfoJobResumed)
  } else {
    trackAnalyticsEvent(ANALYTICS_EVENT.jobResume)
  }
  let job = entry.job
  if (job.status === 'paused') {
    job = { ...job, status: 'running', updatedAtMs: Date.now() }
    await saveWfoJob(job)
  }
  await executeJob(job, entry.progress, { cancelPreset: false, fresh: false })
}

/** Finalise a cancelled job: re-enter the runner with the cancel
 * flag set, which stitches the accumulated folds into a cancelled
 * result record instead of discarding them. */
async function finaliseJob(entry: WfoJobEntry): Promise<void> {
  if (_activeStoredJob.value !== undefined) {
    return
  }
  await executeJob(entry.job, entry.progress, { cancelPreset: true, fresh: false })
}

/** Cancel from the list: the executing job takes the running
 * view's cancel path; a dormant job is marked cancelled and
 * finalised on the spot, so its partial result lands in the
 * stored list like any wind-down. */
async function cancelJob(entry: WfoJobEntry): Promise<void> {
  if (_activeStoredJob.value?.jobId === entry.job.jobId) {
    cancelRun()
    return
  }
  trackAnalyticsEvent(ANALYTICS_EVENT.jobCancel)
  const job = { ...entry.job, status: 'cancelled' as const, updatedAtMs: Date.now() }
  await saveWfoJob(job)
  await finaliseJob({ job, progress: entry.progress })
}

/** Pause from the list: the executing job pauses at its next
 * evaluation boundary; a dormant running job simply stops being
 * resumable-on-sight and waits as 'paused' for an explicit
 * resume. */
async function pauseJob(entry: WfoJobEntry): Promise<void> {
  if (_activeStoredJob.value?.jobId === entry.job.jobId) {
    pauseRun()
    return
  }
  trackAnalyticsEvent(ANALYTICS_EVENT.jobPause)
  await saveWfoJob({ ...entry.job, status: 'paused', updatedAtMs: Date.now() })
  _jobs.value = await listWfoJobs()
}

function jobStatusLabel(entry: WfoJobEntry): string {
  return entry.job.status === 'running'
    ? t('tester.wfo.jobRunning')
    : entry.job.status === 'paused'
      ? t('tester.wfo.jobPaused')
      : t('tester.wfo.jobCancelling')
}

function jobBestLabel(entry: WfoJobEntry): string {
  const best = entry.progress?.bestScore
  return best === null || best === undefined ? t('tester.wfo.notAvailable') : format(best, 1)
}

/** The trial readout, "Trial X of Y": the total only ever comes
 * from the search itself (a grid's candidate count, a sampler's
 * budget), so a position without a known total reads as the
 * bare count — never as a fraction of an invented one. */
function trialLabel(done: number, total: number | undefined): string {
  return total === undefined
    ? t('tester.wfo.trialOnly', { done })
    : t('tester.wfo.trialOfTotal', { done, total })
}

function jobTrialLabel(entry: WfoJobEntry): string | undefined {
  const done = entry.progress?.foldTrials
  if (done === null || done === undefined) {
    return undefined
  }
  const total = entry.progress?.foldTrialsTotal
  return trialLabel(done, total === null ? undefined : total)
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
  _jobs.value = await listWfoJobs()
  // The account's parameter-set history for this script: load it,
  // then backfill the completed runs this device already holds —
  // the upload is idempotent per run, so a second device or a
  // second mount adds nothing twice.
  _scriptKey.value = await sha256Hex(props.source)
  void paramSets.load(_scriptKey.value)
  for (const stored of _stored.value) {
    if (stored.scriptSourceHash === _scriptKey.value) {
      const request = paramRunFromRecord(stored)
      if (request !== undefined) {
        void paramSets.recordRun(request)
      }
    }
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
  // This instance's own unfinished business, in the order it must
  // be settled: a cancelled job is finalised into its partial
  // result first (it will never run again), then a running job
  // resumes from its checkpoint. A paused job deliberately does
  // neither — it waits for its explicit resume in the list.
  const own = _jobs.value.filter((entry) => entry.job.context.instanceKey === _instanceKey.value)
  const cancelled = own.find((entry) => entry.job.status === 'cancelled')
  if (cancelled !== undefined) {
    await finaliseJob(cancelled)
    return
  }
  const running = own.find((entry) => entry.job.status === 'running')
  if (running !== undefined) {
    await resumeJob(running, true)
  }
})

onUnmounted(() => {
  // Terminating the pool is resource cleanup only — the workers
  // cannot outlive their panel. It is NOT a job termination: the
  // flag disarms the in-flight execution's settle (see the guard
  // in executeJob), so the durable job survives the unmount at
  // its last checkpoint and the checkpoint/resume path picks it
  // up on the next mount. Only an explicit user Cancel ends a
  // job, and that path (cancelRun) runs on the mounted panel.
  _unmounted = true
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
  const chartTheme = chartThemeFor(settings.appTheme)
  _chart = createChart(_chartContainer.value, {
    height: _chartContainer.value.clientHeight || 200,
    width: _chartContainer.value.clientWidth,
    layout: {
      background: { color: chartTheme.background },
      textColor: chartTheme.text,
      fontFamily: "Consolas, 'Cascadia Code', monospace",
      attributionLogo: false,
    },
    grid: { vertLines: { color: chartTheme.grid }, horzLines: { color: chartTheme.grid } },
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
  <section
    class="flex min-w-0 flex-col gap-3"
    data-testid="wfo-panel"
    :data-density="settings.tableDensity"
  >
    <!-- The panel lives in the bottom sheet's single scroll region,
         whose compact snap shows only a slice of this long panel:
         the header sticks to the sheet's top so Back (and with it
         the way out of a running job's view) stays reachable at
         any scroll depth, instead of scrolling away with the form. -->
    <header
      class="sticky top-0 z-10 -mx-3 flex flex-wrap items-center gap-2 border-b border-border bg-surface px-3 py-1.5"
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
      <OptimiserViewToggle />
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
              <FieldHelp
                field="cadence"
                :label="t('tester.wfo.cadenceLabel')"
                :text="t('tester.wfo.help.cadence')"
              />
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
              <FieldHelp
                field="min_train"
                :label="t('tester.wfo.minTrainLabel')"
                :text="t('tester.wfo.help.minTrain')"
              />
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
              <FieldHelp
                field="score"
                :label="t('tester.wfo.scoreLabel')"
                :text="t('tester.wfo.help.score')"
              />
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
          <span class="text-[11px] text-muted">{{ t('tester.wfo.presetCaption') }}</span>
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
          <!-- The tap receipt: what the preset set, and the run it
               is started with, in the same place the tap happened.
               The panel's Start button renames itself further down
               the form; on a phone that change is off-screen, so
               this line and its button are the feedback. -->
          <div
            v-if="_presetNotice !== undefined"
            class="flex flex-wrap items-center gap-2"
            data-testid="wfo-preset-notice"
          >
            <span class="text-[12px] text-fg">
              {{
                t('tester.wfo.presetApplied', {
                  preset: presetLabel(_presetNotice),
                  validation: validationLabel(_validation),
                  search: searchLabel(_search),
                })
              }}
            </span>
            <button
              type="button"
              class="flex min-h-8 items-center gap-1 rounded border border-accent px-3 py-1 text-[12px] text-fg outline-none focus:border-accent disabled:opacity-40"
              data-testid="wfo-preset-start"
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
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <label class="flex items-center gap-1 text-[12px] text-muted">
              {{ t('tester.wfo.validationLabel') }}
              <FieldHelp
                field="validation"
                :label="t('tester.wfo.validationLabel')"
                :text="t('tester.wfo.help.validation')"
              />
              <select
                v-model="_validation"
                class="h-8 rounded-md border border-border bg-surface-muted px-1.5 text-[13px] text-fg"
                data-testid="wfo-validation"
                @change="_presetNotice = undefined"
              >
                <option value="walk-forward">{{ t('tester.wfo.validationWalkForward') }}</option>
                <option value="single-window">{{ t('tester.wfo.validationSingle') }}</option>
              </select>
            </label>
            <label class="flex items-center gap-1 text-[12px] text-muted">
              {{ t('tester.wfo.searchLabel') }}
              <FieldHelp
                field="search"
                :label="t('tester.wfo.searchLabel')"
                :text="t('tester.wfo.help.search')"
              />
              <select
                v-model="_search"
                class="h-8 rounded-md border border-border bg-surface-muted px-1.5 text-[13px] text-fg"
                data-testid="wfo-search"
                @change="_presetNotice = undefined"
              >
                <option value="bayesian">{{ t('tester.wfo.searchBayesian') }}</option>
                <option value="grid">{{ t('tester.wfo.searchGrid') }}</option>
                <option value="random">{{ t('tester.wfo.searchRandom') }}</option>
              </select>
            </label>
            <label v-if="_search !== 'grid'" class="flex items-center gap-1 text-[12px] text-muted">
              {{ t('tester.wfo.budgetLabel') }}
              <FieldHelp
                field="budget"
                :label="t('tester.wfo.budgetLabel')"
                :text="t('tester.wfo.help.budget')"
              />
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
              <FieldHelp
                field="seed"
                :label="t('tester.wfo.seedLabel')"
                :text="t('tester.wfo.help.seed')"
              />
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
              <span v-if="draft.input.type === 'integer'" class="flex items-center gap-1">
                <select
                  v-model="draft.stepMode"
                  class="h-7 rounded border border-border bg-surface px-1 text-fg"
                >
                  <option value="linear">{{ t('tester.wfo.stepLinear') }}</option>
                  <option value="fibonacci">{{ t('tester.wfo.stepFibonacci') }}</option>
                </select>
                <FieldHelp
                  field="step"
                  :label="t('tester.wfo.stepLabel')"
                  :text="t('tester.wfo.help.step')"
                />
              </span>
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

        <!-- Jobs before results: a run in flight is the thing a
             returning user is looking for, and its controls (resume,
             pause, cancel) live on its row, not behind the panel it
             was started from. -->
        <div v-if="_jobs.length > 0" class="flex flex-col gap-1" data-testid="wfo-jobs">
          <span class="text-[12px] font-semibold">{{ t('tester.wfo.jobsTitle') }}</span>
          <div
            v-for="entry in _jobs"
            :key="entry.job.jobId"
            class="flex flex-col gap-0.5 text-[12px]"
            data-testid="wfo-job-row"
          >
            <span class="text-fg">
              {{ entry.job.context.strategyTitle }} · {{ entry.job.context.symbol }} ·
              {{ entry.job.context.appTimeframe }} ·
              <span class="text-muted">{{ jobStatusLabel(entry) }}</span>
            </span>
            <span class="text-[11px] text-muted">
              {{
                t('tester.wfo.progressLine', {
                  done: entry.progress?.foldsCompleted ?? 0,
                  total: entry.progress?.foldsTotal ?? 0,
                  candidates: entry.progress?.candidatesCompleted ?? 0,
                })
              }}
              <template v-if="jobTrialLabel(entry) !== undefined">
                · {{ jobTrialLabel(entry) }}
              </template>
              ·
              {{ t('tester.wfo.jobBest', { best: jobBestLabel(entry) }) }}
              ·
              {{
                t('tester.wfo.elapsed', {
                  time: formatDuration(entry.progress?.elapsedMs ?? 0),
                })
              }}
            </span>
            <div class="flex flex-wrap gap-1">
              <button
                v-if="entry.job.status !== 'cancelled'"
                type="button"
                class="flex min-h-7 items-center rounded border border-border px-2 py-0.5 text-[11px] text-fg outline-none focus:border-accent disabled:opacity-40"
                data-testid="wfo-job-resume"
                :disabled="_activeStoredJob !== undefined"
                @click="resumeJob(entry, false)"
              >
                {{ t('tester.wfo.jobResumeButton') }}
              </button>
              <button
                v-if="entry.job.status === 'running'"
                type="button"
                class="flex min-h-7 items-center rounded border border-border px-2 py-0.5 text-[11px] text-muted outline-none focus:border-accent disabled:opacity-40"
                data-testid="wfo-job-pause"
                :disabled="
                  _activeStoredJob !== undefined && _activeStoredJob.jobId !== entry.job.jobId
                "
                @click="pauseJob(entry)"
              >
                {{ t('tester.wfo.jobPauseButton') }}
              </button>
              <button
                v-if="entry.job.status !== 'cancelled'"
                type="button"
                class="flex min-h-7 items-center rounded border border-border px-2 py-0.5 text-[11px] text-muted outline-none focus:border-accent disabled:opacity-40"
                data-testid="wfo-job-cancel"
                :disabled="
                  _activeStoredJob !== undefined && _activeStoredJob.jobId !== entry.job.jobId
                "
                @click="cancelJob(entry)"
              >
                {{ t('tester.wfo.cancelButton') }}
              </button>
            </div>
          </div>
        </div>

        <div
          v-if="_namedSets.length > 0"
          class="flex flex-col gap-1"
          data-testid="wfo-param-sets-named"
        >
          <span class="text-[12px] font-semibold">{{ t('tester.wfo.paramSets.namedTitle') }}</span>
          <div
            v-for="entry in _namedSets"
            :key="entry.id"
            class="flex flex-col gap-0.5 text-[12px]"
            data-testid="wfo-param-set-row"
          >
            <div class="flex flex-wrap items-center gap-2">
              <span v-if="_renamingSetId !== entry.id" class="text-fg">{{ entry.name }}</span>
              <template v-else>
                <input
                  v-model="_renameDraft"
                  type="text"
                  maxlength="60"
                  class="min-h-7 rounded border border-border bg-transparent px-2 py-0.5 text-[12px] text-fg outline-none focus:border-accent"
                  data-testid="wfo-param-set-rename-input"
                />
                <button
                  type="button"
                  class="flex min-h-7 items-center rounded border border-border px-2 py-0.5 text-[11px] text-fg outline-none focus:border-accent"
                  data-testid="wfo-param-set-rename-save"
                  @click="confirmRenameSet(entry)"
                >
                  {{ t('tester.wfo.paramSets.save') }}
                </button>
                <button
                  type="button"
                  class="flex min-h-7 items-center rounded border border-border px-2 py-0.5 text-[11px] text-muted outline-none focus:border-accent"
                  @click="cancelRenameSet"
                >
                  {{ t('tester.wfo.paramSets.cancel') }}
                </button>
              </template>
              <button
                type="button"
                class="flex min-h-7 items-center rounded border border-border px-2 py-0.5 text-[11px] text-fg outline-none focus:border-accent"
                data-testid="wfo-param-set-apply"
                @click="applyParamSet(entry, 'named')"
              >
                {{ t('tester.wfo.paramSets.apply') }}
              </button>
              <button
                v-if="_renamingSetId !== entry.id"
                type="button"
                class="flex min-h-7 items-center rounded border border-border px-2 py-0.5 text-[11px] text-muted outline-none focus:border-accent"
                data-testid="wfo-param-set-rename"
                @click="startRenameSet(entry)"
              >
                {{ t('tester.wfo.paramSets.rename') }}
              </button>
              <button
                type="button"
                class="flex min-h-7 items-center rounded border border-border px-1.5 text-muted outline-none focus:border-accent"
                :aria-label="t('tester.wfo.paramSets.delete')"
                data-testid="wfo-param-set-delete"
                @click="deleteNamedSet(entry)"
              >
                <PhTrash :size="12" aria-hidden="true" />
              </button>
            </div>
            <span class="text-[11px] text-muted">{{ paramSetOriginLine(entry) }}</span>
          </div>
        </div>

        <div
          v-if="_historyRuns.length > 0"
          class="flex flex-col gap-1"
          data-testid="wfo-param-sets-history"
        >
          <span class="text-[12px] font-semibold">{{
            t('tester.wfo.paramSets.historyTitle')
          }}</span>
          <div
            v-for="entry in _historyRuns"
            :key="entry.id"
            class="flex flex-col gap-0.5 text-[12px]"
            data-testid="wfo-param-set-row"
          >
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-fg">
                {{
                  entry.runType === 'walk-forward'
                    ? t('tester.wfo.paramSets.runTypeWalkForward')
                    : t('tester.wfo.paramSets.runTypeOptimisation')
                }}
              </span>
              <button
                type="button"
                class="flex min-h-7 items-center rounded border border-border px-2 py-0.5 text-[11px] text-fg outline-none focus:border-accent"
                data-testid="wfo-param-set-apply"
                @click="applyParamSet(entry, 'run')"
              >
                {{ t('tester.wfo.paramSets.apply') }}
              </button>
            </div>
            <span class="text-[11px] text-muted">{{ paramSetOriginLine(entry) }}</span>
          </div>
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
          v-if="_stored.length === 0 && _jobs.length === 0 && props.storedSummary === undefined"
          class="text-[12px] text-muted"
          data-testid="wfo-runs-empty"
        >
          {{ t('tester.wfo.runsEmpty') }}
        </p>
      </template>
    </template>

    <template v-else-if="_view === 'running'">
      <!-- Both optimiser views render under this one panel mount;
           switching only toggles which surface is visible, so a
           view switch can never remount (and restart) the tester
           subtree the freeze fix stabilised. -->
      <div
        v-show="settings.optimiserView === 'control'"
        class="flex flex-col gap-2 min-[1100px]:grid min-[1100px]:grid-cols-2"
        data-testid="optimiser-control-running"
      >
        <OptimiserBestCard
          :best="_bestSoFar"
          :score-kind="_activeStoredJob?.context.config.score ?? 'stern'"
          :curve="_record?.folds[0]?.curve ?? []"
          :equity="[]"
          :settled="false"
          :running="true"
          @apply-best="applyBestFromCard"
        />
        <OptimiserJobsColumn
          :entries="_jobs"
          :instance-key="_instanceKey"
          :active-job-id="_activeStoredJob?.jobId"
          @resume="resumeJob($event, false)"
          @pause="pauseJob"
          @cancel="cancelJob"
        />
      </div>
      <div v-show="settings.optimiserView === 'map'" data-testid="optimiser-map-running">
        <ParameterMap
          v-if="_runningIsSingleWindow && _mapDimensions.length > 0"
          :trials="_mapTrials"
          :dimensions="_mapDimensions"
          :score-kind="_activeStoredJob?.context.config.score ?? 'stern'"
          :running="true"
          :truncated="false"
          :tested-done="_progress?.candidatesCompleted ?? 0"
          :tested-total="_progress?.candidatesTotal ?? 0"
          @apply-trial="applyTrialFromMap"
        />
        <p
          v-else
          class="rounded-md border border-border p-3 text-[12px] text-muted"
          data-testid="optimiser-map-wfo-empty"
        >
          {{ t('tester.wfo.optimiser.wfoEmpty') }}
        </p>
        <p class="mt-1 text-[11px] text-muted">{{ t('tester.wfo.optimiser.guideNote') }}</p>
      </div>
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
        {{ trialLabel(_progress.foldTrials, _progress.foldTrialsTotal) }}
        ·
        {{
          t('tester.wfo.jobBest', {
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
      <!-- The trial bar: the fold bar below measures the whole
           run, this one measures the search the user is watching
           right now — trial done of the fold's planned total. -->
      <div
        v-if="_progress?.foldTrialsTotal !== undefined"
        class="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted"
        role="progressbar"
        :aria-valuemin="0"
        :aria-valuemax="100"
        :aria-valuenow="_trialPercent"
        data-testid="wfo-progress-trial-bar"
      >
        <div class="h-full rounded-full bg-accent" :style="{ width: `${_trialPercent}%` }" />
      </div>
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
      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          class="flex min-h-8 items-center gap-1 rounded border border-border px-3 py-1 text-[12px] text-fg outline-none focus:border-accent"
          data-testid="wfo-pause"
          @click="pauseRun"
        >
          <PhPause :size="14" aria-hidden="true" />
          <span>{{ t('tester.wfo.jobPauseButton') }}</span>
        </button>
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
      <p class="text-[11px] text-muted">{{ t('tester.wfo.closeKeepsJob') }}</p>
    </template>

    <template v-else-if="_view === 'results' && _record">
      <div
        v-show="settings.optimiserView === 'control'"
        class="flex flex-col gap-2 min-[1100px]:grid min-[1100px]:grid-cols-2"
        data-testid="optimiser-control-results"
      >
        <OptimiserBestCard
          :best="_bestCardCandidate"
          :score-kind="_record.config.score"
          :curve="_record.folds[0]?.curve ?? []"
          :equity="_record.stitchedEquity"
          :settled="true"
          :running="false"
          @apply-best="applyBestFromCard"
        />
        <OptimiserJobsColumn
          :entries="_jobs"
          :instance-key="_instanceKey"
          :active-job-id="_activeStoredJob?.jobId"
          @resume="resumeJob($event, false)"
          @pause="pauseJob"
          @cancel="cancelJob"
        />
      </div>
      <div v-show="settings.optimiserView === 'map'" data-testid="optimiser-map-results">
        <ParameterMap
          v-if="
            _recordIsSingleWindow &&
            _record.folds[0]?.trials !== undefined &&
            _mapDimensions.length > 0
          "
          :trials="_mapTrials"
          :dimensions="_mapDimensions"
          :score-kind="_record.config.score"
          :running="false"
          :truncated="_record.folds[0]?.trialsTruncated ?? false"
          :tested-done="_record.folds[0]?.candidateCount ?? 0"
          :tested-total="_record.folds[0]?.candidateCount ?? 0"
          @apply-trial="applyTrialFromMap"
          @save-set="startSaveSet"
        />
        <div
          v-if="_saveSetDraft !== undefined"
          class="mt-2 flex flex-col gap-1"
          data-testid="wfo-param-set-save-form"
        >
          <span class="text-[12px] font-semibold">{{ t('tester.wfo.paramSets.saveAsSet') }}</span>
          <div class="flex flex-wrap items-center gap-2">
            <input
              v-model="_saveSetDraft.name"
              type="text"
              maxlength="60"
              class="min-h-7 rounded border border-border bg-transparent px-2 py-0.5 text-[12px] text-fg outline-none focus:border-accent"
              :placeholder="t('tester.wfo.paramSets.saveNamePlaceholder')"
              data-testid="wfo-param-set-save-name"
            />
            <button
              type="button"
              class="flex min-h-7 items-center rounded border border-border px-2 py-0.5 text-[11px] text-fg outline-none focus:border-accent disabled:opacity-40"
              data-testid="wfo-param-set-save-confirm"
              :disabled="_saveSetDraft.name.trim().length === 0"
              @click="confirmSaveSet"
            >
              {{ t('tester.wfo.paramSets.save') }}
            </button>
            <button
              type="button"
              class="flex min-h-7 items-center rounded border border-border px-2 py-0.5 text-[11px] text-muted outline-none focus:border-accent"
              @click="cancelSaveSet"
            >
              {{ t('tester.wfo.paramSets.cancel') }}
            </button>
          </div>
          <span v-if="_saveSetFailed" class="text-[11px] text-short">
            {{ t('tester.wfo.paramSets.saveFailed') }}
          </span>
        </div>
        <div
          v-else
          class="rounded-md border border-border p-3 text-[12px] text-muted"
          data-testid="optimiser-map-empty"
        >
          <p v-if="!_recordIsSingleWindow">{{ t('tester.wfo.optimiser.wfoEmpty') }}</p>
          <p v-else-if="_record.baseInputs === undefined">
            {{ t('tester.wfo.optimiser.emptyPreTrials') }}
          </p>
          <p v-else-if="_mapDimensions.length === 0">
            {{ t('tester.wfo.optimiser.emptyNoDimensions') }}
          </p>
          <p v-else>{{ t('tester.wfo.optimiser.emptyNoTrials') }}</p>
          <p class="mt-1 text-[11px]">{{ t('tester.wfo.optimiser.guideNote') }}</p>
        </div>
      </div>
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
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h4 class="text-[12px] font-semibold">
            {{ _isCandidate ? t('tester.wfo.searchRecordTitle') : t('tester.wfo.foldTableTitle') }}
          </h4>
          <DensityToggle />
        </div>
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
            entry.measured === 0
              ? t('tester.wfo.stabilityNoData', { title: titleOf(entry.inputId) })
              : t('tester.wfo.stabilityLine', {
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
