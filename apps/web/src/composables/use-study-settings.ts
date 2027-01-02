import { computed, ref, type ComputedRef } from 'vue'
import { useI18n } from 'vue-i18n'

import { timeframeMs } from '@dachart/shared/candle-helpers.js'

import { sha256Hex } from '@dachart/shared/wfo.js'

import type { PaneState, PaneStudyInstance } from '@dachart/shared/layout.js'

import { PINE_PROTOCOL_VERSION, toPineTimeframe } from '@dachart/shared/pine.js'
import { type PineInputValue } from '@dachart/shared/pine-input-value.type.js'

import { type PineRunRequest } from '@dachart/shared/pine-run-request.interface.js'

import {
  toPropertyOverrideRecord,
  type TesterProperties,
} from '@dachart/shared/tester-properties.js'

import { ANALYTICS_EVENT, trackAnalyticsEvent } from '../analytics'

import { formatDate, formatNumber } from '../i18n'

import { strategyEntryKey } from '../pine/active-strategy'

import {
  appliedFromCommunityBest,
  appliedFromRun,
  paramSetApplyValues,
  paramSetDeviations,
} from '../pine/param-set-history'

import { activeWfoJobFor } from '../pine/wfo-active-jobs'

import { defaultInputsRecord } from '../pine/wfo-apply'

import { closedRunCandles } from '../pine/replay.js'

import { useAuthStore } from '../stores/auth-store.js'

import { useLayoutStore } from '../stores/layout-store.js'

import { useMarketStore } from '../stores/market-store.js'

import { useParamSetsStore } from '../stores/param-sets-store.js'

import { usePineStore } from '../stores/pine-store.js'

import { useReplayStore } from '../stores/replay-store.js'

import { type StudySettings } from './study-settings.interface'

export function useStudySettings(options: {
  pane: () => PaneState
  paneIndex: number
  studies: ComputedRef<readonly PaneStudyInstance[]>
  instanceKey: (study: PaneStudyInstance) => string
  onEditStudy: () => void
}): StudySettings {
  const { t } = useI18n()
  const auth = useAuthStore()
  const layout = useLayoutStore()
  const market = useMarketStore()
  const paramSets = useParamSetsStore()
  const pine = usePineStore()
  const replay = useReplayStore()
  const pane = options.pane
  const paneIndex = options.paneIndex
  const studies = options.studies
  const instanceKey = options.instanceKey
  const onEditStudy = options.onEditStudy

  const settingsOpen = ref(false)
  let settingsTimer: ReturnType<typeof setTimeout> | undefined

  // The run request for this pane's study, built the way the editor
  // builds it (closed candles only), with the source and inputs given.
  function buildStudyRequest(
    source: string,
    inputs: Record<string, PineInputValue>,
    properties?: TesterProperties,
  ): PineRunRequest | undefined {
    const paneState = pane()
    const pineTimeframe = toPineTimeframe(paneState.timeframe)
    if (!pineTimeframe) {
      return undefined
    }
    const barMs = timeframeMs(paneState.timeframe) ?? 0
    const candles = closedRunCandles(
      market.seriesFor(paneState),
      barMs,
      Date.now(),
      replay.active ? replay.cutoffMs : undefined,
    )
    if (candles.length === 0) {
      return undefined
    }
    return {
      protocolVersion: PINE_PROTOCOL_VERSION,
      source,
      symbol: paneState.symbolId,
      timeframe: pineTimeframe,
      candles,
      inputs,
      ...(properties !== undefined ? { properties: toPropertyOverrideRecord(properties) } : {}),
    }
  }

  const settingsStudyId = ref<string | undefined>(undefined)

  const settingsStudy = computed(() =>
    studies.value.find((study) => instanceKey(study) === settingsStudyId.value),
  )

  // The open script's identity for the parameter-set history: the
  // same source hash the optimiser keys its runs by, so a set
  // stored from a run finds the sheet of the same script. The hash
  // is async, so it resolves into a ref when the sheet opens.
  const settingsScriptKey = ref<string | undefined>(undefined)

  /**
   * Long-press entry into a study instance's settings (TradingView's
   * model): the settings sheet edits the editor's run state, so the
   * editor is first made to hold this instance's study, re-run with its
   * stored inputs, and only then does the sheet open on the study's
   * real input list. The run is marked with the instance id, so only
   * this instance's result changes.
   */
  async function openStudySettings(instanceId: string): Promise<void> {
    const study = studies.value.find((entry) => instanceKey(entry) === instanceId)
    if (!study) {
      return
    }
    settingsStudyId.value = instanceId
    settingsScriptKey.value = undefined
    const scriptKeyPromise = sha256Hex(study.source).then((key) => {
      // A fast second open must not let the first open's hash land
      // on the wrong script.
      if (settingsStudyId.value === instanceId) {
        settingsScriptKey.value = key
        void paramSets.load(key)
      }
      return key
    })
    const isCurrent =
      pine.source === study.source &&
      (study.scriptId === undefined || pine.activeId === study.scriptId)
    if (!isCurrent) {
      if (
        study.scriptId !== undefined &&
        pine.scripts.some((script) => script.id === study.scriptId)
      ) {
        pine.selectScript(study.scriptId)
      } else {
        pine.newDraft(study.source, study.name)
      }
    }
    // A guest's undefined token is a valid load: the candles endpoint
    // serves public market data to guests and accounts alike.
    await market.loadSeries(auth.accessToken, pane())
    pine.setSessionTesterProperties(study.testerProperties)
    const request = buildStudyRequest(
      study.source,
      { ...(study.inputs ?? {}) },
      study.testerProperties,
    )
    if (!request) {
      return
    }
    pine.setTargetPane(paneIndex)
    pine.markRunInstance(paneIndex, instanceId)
    await pine.run(request)
    await preloadCommunityBest(study, instanceId, scriptKeyPromise)
    settingsOpen.value = true
  }

  /**
   * The Community Best preload: the champion for this script on
   * the pane's market, loaded at the same point as the account's
   * own sets (the endpoint is public, so guests load it too). A
   * hit becomes the instance's stand — through the same apply
   * path as the load-last button — but only where the instance
   * carries no stand of its own yet: a study with stored input
   * overrides, or an already-applied set, is the user's own stand
   * and is never overwritten by a preload. A miss or a failed load
   * changes nothing at all: the defaults stand, no banner, no
   * error.
   */
  async function preloadCommunityBest(
    study: PaneStudyInstance,
    instanceId: string,
    scriptKeyPromise: Promise<string>,
  ): Promise<void> {
    const scriptKey = await scriptKeyPromise
    if (settingsStudyId.value !== instanceId) {
      return
    }
    const paneState = pane()
    const champion = await paramSets.loadCommunityBest({
      scriptKey,
      exchange: paneState.source,
      symbolId: paneState.symbolId,
      timeframe: paneState.timeframe,
    })
    if (champion === undefined || settingsStudyId.value !== instanceId) {
      return
    }
    const entryKey = strategyEntryKey(paneIndex, instanceId)
    const hasOwnStand =
      paramSets.appliedFor(entryKey) !== undefined ||
      (study.inputs !== undefined && Object.keys(study.inputs).length > 0)
    if (hasOwnStand) {
      return
    }
    const values = paramSetApplyValues(pine.inputs, champion.inputs)
    for (const [id, value] of Object.entries(values)) {
      pine.setInputValue(id, value)
    }
    paramSets.markApplied(entryKey, appliedFromCommunityBest(champion))
    trackAnalyticsEvent(ANALYTICS_EVENT.communityBestShown, { run_type: champion.runType })
    trackAnalyticsEvent(ANALYTICS_EVENT.communityBestApplied, { run_type: champion.runType })
    if (settingsTimer) {
      clearTimeout(settingsTimer)
    }
    void rerunStudy()
  }

  function onEditStudyInEditor(): void {
    const study = settingsStudy.value
    if (!study) {
      return
    }
    pine.openStudyInEditor(study)
    settingsOpen.value = false
    onEditStudy()
  }

  // While an optimisation job runs on this instance its live
  // preview owns the settings: a manual edit would be overwritten
  // by the next trial anyway, so edits (and the reset) are
  // suspended until the job ends and its apply lands as a normal,
  // editable settings state.
  const optimiserActive = computed(
    () =>
      settingsStudyId.value !== undefined &&
      activeWfoJobFor(strategyEntryKey(paneIndex, settingsStudyId.value)) !== undefined,
  )

  function onStudyInputChange(id: string, value: PineInputValue): void {
    if (optimiserActive.value) {
      return
    }
    pine.setInputValue(id, value)
    if (settingsTimer) {
      clearTimeout(settingsTimer)
    }
    settingsTimer = setTimeout(() => {
      void rerunStudy()
    }, 450)
  }

  /**
   * Reset to the script's declared defaults (TradingView parity):
   * every input goes back to its declared default value, then the
   * instance re-runs and writes the defaults into its layout
   * entry through the same path as a manual edit. The usage event
   * rides with the button — a control nobody presses is a control
   * to remove, and this one is counted from day one.
   */
  function resetStudyInputsToDefaults(): void {
    if (optimiserActive.value || settingsStudyId.value === undefined) {
      return
    }
    const defaults = defaultInputsRecord(pine.inputs)
    for (const [id, value] of Object.entries(defaults)) {
      pine.setInputValue(id, value)
    }
    // The defaults are not the applied set: the origin label goes
    // with the stand it described.
    paramSets.clearApplied(strategyEntryKey(paneIndex, settingsStudyId.value))
    if (settingsTimer) {
      clearTimeout(settingsTimer)
    }
    trackAnalyticsEvent(ANALYTICS_EVENT.settingsResetDefaults)
    void rerunStudy()
  }

  // A settings change re-runs the instance live and writes the
  // overrides back into its layout entry, exactly like an editor run
  // writes a new instance.
  async function rerunStudy(): Promise<void> {
    const instanceId = settingsStudyId.value
    if (instanceId === undefined) {
      return
    }
    const request = buildStudyRequest(
      pine.source,
      pine.overridesFor(pine.inputs),
      pine.sessionTesterProperties,
    )
    if (!request) {
      return
    }
    pine.setTargetPane(paneIndex)
    pine.markRunInstance(paneIndex, instanceId)
    await pine.run(request)
    if (pine.status === 'done') {
      layout.updatePane(paneIndex, {
        studies: studies.value.map((entry) =>
          instanceKey(entry) === instanceId
            ? {
                id: instanceId,
                name: pine.name,
                source: request.source,
                ...(pine.activeId !== undefined ? { scriptId: pine.activeId } : {}),
                inputs: { ...request.inputs },
                overlay: pine.result?.meta?.overlay === true,
                // The eye state is the user's visibility choice, not
                // a property of the run, so it carries over too.
                ...(entry.hidden !== undefined ? { hidden: entry.hidden } : {}),
                // The markers choice is the same kind of chrome
                // state, so it carries over on the same terms.
                ...(entry.hideMarkers !== undefined ? { hideMarkers: entry.hideMarkers } : {}),
                // The long-exit-labels opt-in is chrome state of
                // the same kind: a re-run must not silently drop a
                // reader's choice to show the tags.
                ...(entry.showLongExitLabels !== undefined
                  ? { showLongExitLabels: entry.showLongExitLabels }
                  : {}),
                // The family exit-labels flag rides along on the
                // same terms (Simon, 2027-01-02).
                ...(entry.showAllExitLabels !== undefined
                  ? { showAllExitLabels: entry.showAllExitLabels }
                  : {}),
                ...(entry.testerRange !== undefined ? { testerRange: entry.testerRange } : {}),
                ...(entry.testerProperties !== undefined
                  ? { testerProperties: entry.testerProperties }
                  : {}),
              }
            : { ...entry },
        ),
      })
    }
  }
  const paramSetSignedIn = computed(() => auth.isAuthenticated)

  const newestStoredRun = computed(() => {
    const key = settingsScriptKey.value
    return key === undefined ? undefined : paramSets.forScript(key)?.runs[0]
  })

  const paramSetLoadAvailable = computed(
    () => !optimiserActive.value && newestStoredRun.value !== undefined,
  )

  /**
   * Load the last optimisation: the newest stored winner for this
   * script lands in the sheet in one tap, the instance re-runs
   * with it, and the set is marked as the instance's stand so the
   * sheet can show where the values came from — and notice when
   * the user later changes one by hand.
   */
  function loadLastOptimisation(): void {
    if (optimiserActive.value || settingsStudyId.value === undefined) {
      return
    }
    const newest = newestStoredRun.value
    if (newest === undefined) {
      return
    }
    const values = paramSetApplyValues(pine.inputs, newest.inputs)
    for (const [id, value] of Object.entries(values)) {
      pine.setInputValue(id, value)
    }
    paramSets.markApplied(
      strategyEntryKey(paneIndex, settingsStudyId.value),
      appliedFromRun(newest),
    )
    if (settingsTimer) {
      clearTimeout(settingsTimer)
    }
    trackAnalyticsEvent(ANALYTICS_EVENT.paramLastOptLoaded, {
      run_type: newest.runType,
    })
    void rerunStudy()
  }

  const appliedParamSet = computed(() =>
    settingsStudyId.value === undefined
      ? undefined
      : paramSets.appliedFor(strategyEntryKey(paneIndex, settingsStudyId.value)),
  )

  const appliedParamSetLabel = computed(() => {
    const applied = appliedParamSet.value
    if (applied === undefined) {
      return undefined
    }
    const parts: string[] = []
    if (applied.kind === 'community') {
      parts.push(t('chart.studySettings.paramSetCommunityBest'))
    } else if (applied.kind === 'named' && applied.name !== undefined) {
      parts.push(t('chart.studySettings.paramSetNamed', { name: applied.name }))
    } else {
      parts.push(t('chart.studySettings.paramSetFromRun'))
    }
    parts.push(applied.symbol, applied.timeframe)
    if (applied.score !== null) {
      parts.push(
        t('chart.studySettings.paramSetScore', {
          scoreKind: applied.scoreKind.toUpperCase(),
          score: formatNumber(applied.score, { maximumFractionDigits: 1 }),
        }),
      )
    }
    if (applied.kind === 'community' && applied.closedTrades != null) {
      parts.push(t('chart.studySettings.paramSetTrades', { count: applied.closedTrades }))
    }
    parts.push(formatDate(new Date(applied.runAtMs)))
    if (applied.kind === 'community' && applied.windowLastBarMs !== undefined) {
      parts.push(
        t('chart.studySettings.paramSetDataUntil', {
          date: formatDate(new Date(applied.windowLastBarMs)),
        }),
      )
    }
    return parts.join(' · ')
  })

  /** The overfit warning under a Community Best label: the values
   * are a backtest result on past data, not a promise — stated
   * wherever the champion's stand is shown. Other origins carry
   * no warning. */
  const appliedParamSetWarning = computed(() =>
    appliedParamSet.value?.kind === 'community'
      ? t('chart.studySettings.paramSetCommunityWarning')
      : undefined,
  )

  const appliedParamSetModified = computed(() => {
    const applied = appliedParamSet.value
    if (applied === undefined) {
      return false
    }
    return paramSetDeviations(applied.inputs, pine.inputValues, pine.inputs).length > 0
  })

  return {
    settingsOpen,
    settingsStudy,
    openStudySettings,
    onEditStudyInEditor,
    onStudyInputChange,
    resetStudyInputsToDefaults,
    optimiserActive,
    paramSetSignedIn,
    paramSetLoadAvailable,
    loadLastOptimisation,
    appliedParamSetLabel,
    appliedParamSetWarning,
    appliedParamSetModified,
  }
}
