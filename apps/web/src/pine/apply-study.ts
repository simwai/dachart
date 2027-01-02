// Putting a library script on a pane from outside the Pine editor:
// the Indicators modal's add action. The flow mirrors the editor's
// run button (run, read the declared placement from the result, check
// the indicator-pane cap, persist the instance with the layout), but
// the script comes from the caller instead of the editor buffer, so
// the buffer, its input overrides and its tester properties are never
// touched: a modal add runs the script exactly as shipped, with its
// declared defaults. The run feeds on closed candles only, like every
// other run in the app.

import {
  findIdenticalStudy,
  LEGACY_STUDY_ID,
  MAX_INDICATOR_PANES,
  panelStudyCount,
  studiesOfPane,
} from '@dachart/shared/layout.js'
import { PINE_PROTOCOL_VERSION, toPineTimeframe } from '@dachart/shared/pine.js'
import { timeframeMs } from '@dachart/shared/candle-helpers.js'
import { ANALYTICS_EVENT, trackAnalyticsEvent } from '../analytics'
import { useActiveStrategyStore } from '../stores/active-strategy-store'
import { useAuthStore } from '../stores/auth-store'
import { useLayoutStore } from '../stores/layout-store'
import { useMarketStore } from '../stores/market-store'
import { usePineStore } from '../stores/pine-store'
import { useReplayStore } from '../stores/replay-store'
import { strategyEntryKey } from './active-strategy'
import { closedRunCandles } from './replay'

export interface ScriptToApply {
  readonly name: string
  readonly source: string
  /** The saved-library id, when the script is one of the user's own:
   * the applied instance keeps the link, like an editor run does. */
  readonly scriptId?: string | undefined
}

export type ApplyScriptOutcome =
  | { readonly kind: 'applied'; readonly instanceId: string }
  | { readonly kind: 'cap-refused' }
  | { readonly kind: 'failed'; readonly message?: string | undefined }

export async function applyScriptToPane(
  paneIndex: number,
  script: ScriptToApply,
): Promise<ApplyScriptOutcome> {
  const layout = useLayoutStore()
  const market = useMarketStore()
  const pine = usePineStore()
  const auth = useAuthStore()
  const replay = useReplayStore()
  const pane = layout.panes[paneIndex]
  if (pane === undefined) {
    return { kind: 'failed' }
  }
  const pineTimeframe = toPineTimeframe(pane.timeframe)
  if (pineTimeframe === undefined) {
    return { kind: 'failed' }
  }
  await market.loadSeries(auth.accessToken, pane)
  const candles = closedRunCandles(
    market.seriesFor(pane),
    timeframeMs(pane.timeframe) ?? 0,
    Date.now(),
    replay.active ? replay.cutoffMs : undefined,
  )
  if (candles.length === 0) {
    return { kind: 'failed' }
  }
  // Applying what the pane already carries at the same settings
  // refreshes that instance instead of stacking a twin: a duplicate
  // would draw the very same plots over the first one's and (for a
  // strategy) earn no legend row of its own, so the chart would
  // keep showing one study while the layout quietly grows. The run
  // below therefore targets the existing instance's id, and the
  // append at the end is skipped for it.
  const identical = findIdenticalStudy(studiesOfPane(pane), {
    name: script.name,
    source: script.source,
    inputs: {},
  })
  const instanceId = identical?.id ?? crypto.randomUUID()
  pine.clearCapRefusal()
  pine.setTargetPane(paneIndex)
  pine.markRunInstance(paneIndex, instanceId)
  await pine.run({
    protocolVersion: PINE_PROTOCOL_VERSION,
    source: script.source,
    symbol: pane.symbolId,
    timeframe: pineTimeframe,
    candles,
    inputs: {},
  })
  if (pine.status !== 'done') {
    return { kind: 'failed', message: pine.error }
  }
  const overlay = pine.result?.meta?.overlay === true
  if (identical !== undefined) {
    const existingId = identical.id ?? LEGACY_STUDY_ID
    trackAnalyticsEvent(ANALYTICS_EVENT.scriptRun, {
      kind: pine.result?.meta?.kind === 'strategy' ? 'strategy' : 'indicator',
    })
    if (pine.result?.meta?.kind === 'strategy') {
      useActiveStrategyStore().setPick(layout.activeId, strategyEntryKey(paneIndex, existingId))
    }
    return { kind: 'applied', instanceId: existingId }
  }
  const existing = studiesOfPane(pane)
  if (!overlay && panelStudyCount(existing) >= MAX_INDICATOR_PANES) {
    // The panel cap refuses the study: it is not applied and not
    // persisted; the pane shows the plain cap notice instead.
    pine.removeAppliedInstance(paneIndex, instanceId)
    pine.noteCapRefusal(paneIndex)
    return { kind: 'cap-refused' }
  }
  // Counted here, past the cap check, so the event means a study was
  // actually added to the pane and computed, not merely attempted.
  trackAnalyticsEvent(ANALYTICS_EVENT.scriptRun, {
    kind: pine.result?.meta?.kind === 'strategy' ? 'strategy' : 'indicator',
  })
  layout.updatePane(paneIndex, {
    studies: [
      ...existing,
      {
        id: instanceId,
        name: script.name,
        source: script.source,
        ...(script.scriptId !== undefined ? { scriptId: script.scriptId } : {}),
        inputs: {},
        overlay,
      },
    ],
  })
  // A freshly applied strategy becomes the layout's active one:
  // its labels are the ones the chart draws and the tester opens
  // on it, instead of every strategy labelling the chart at once.
  if (pine.result?.meta?.kind === 'strategy') {
    useActiveStrategyStore().setPick(layout.activeId, strategyEntryKey(paneIndex, instanceId))
  }
  return { kind: 'applied', instanceId }
}
