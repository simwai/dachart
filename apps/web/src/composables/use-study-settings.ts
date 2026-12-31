import { computed, ref, type ComputedRef } from 'vue'

import { timeframeMs } from '@dachart/shared/candle-helpers.js'

import type { PaneState, PaneStudyInstance } from '@dachart/shared/layout.js'

import {
  PINE_PROTOCOL_VERSION,
  toPineTimeframe,
  type PineInputValue,
} from '@dachart/shared/pine.js'

import { type PineRunRequest } from '@dachart/shared/pine-run-request.js'

import {
  toPropertyOverrideRecord,
  type TesterProperties,
} from '@dachart/shared/tester-properties.js'

import { ANALYTICS_EVENT, trackAnalyticsEvent } from '../analytics'

import { strategyEntryKey } from '../pine/active-strategy'

import { activeWfoJobFor } from '../pine/wfo-active-jobs'

import { defaultInputsRecord } from '../pine/wfo-apply'

import { closedRunCandles } from '../pine/replay.js'

import { useAuthStore } from '../stores/auth-store.js'

import { useLayoutStore } from '../stores/layout-store.js'

import { useMarketStore } from '../stores/market-store.js'

import { usePineStore } from '../stores/pine-store.js'

import { useReplayStore } from '../stores/replay-store.js'

import { type StudySettings } from './study-settings'

export function useStudySettings(options: {
  pane: () => PaneState
  paneIndex: number
  studies: ComputedRef<readonly PaneStudyInstance[]>
  instanceKey: (study: PaneStudyInstance) => string
  onEditStudy: () => void
}): StudySettings {
  const auth = useAuthStore()
  const layout = useLayoutStore()
  const market = useMarketStore()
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
    settingsOpen.value = true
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
  return {
    settingsOpen,
    settingsStudy,
    openStudySettings,
    onEditStudyInEditor,
    onStudyInputChange,
    resetStudyInputsToDefaults,
    optimiserActive,
  }
}
