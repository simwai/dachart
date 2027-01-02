import { timeframeMs } from '@dachart/shared/candle-helpers.js'
import { LEGACY_STUDY_ID, studiesOfPane, type PaneState } from '@dachart/shared/layout.js'
import { toPropertyOverrideRecord } from '@dachart/shared/tester-properties.js'
import { PINE_PROTOCOL_VERSION, toPineTimeframe } from '@dachart/shared/pine.js'
import { closedRunCandles } from './replay'
import { useLayoutStore } from '../stores/layout-store'
import { useMarketStore } from '../stores/market-store'
import { usePineStore } from '../stores/pine-store'

// One generation per pane: starting a new pass invalidates any pass
// still in flight for that pane, so a result computed from a previous
// symbol or timeframe can never land on the newer candles.
const generations = new Map<number, number>()

// Panes with a pass currently between its first await and its end.
// The generation check alone cannot stop a superseded pass's worker
// job: the run it already posted still occupies the single Pine
// worker, and every pass the user triggers behind it queues up, so a
// slow or hanging script makes the pane load again and again instead
// of settling. A new pass for a pane in this set therefore terminates
// the worker first, which fails the stale job on the spot.
const inFlightPanes = new Set<number>()

function nextGeneration(index: number): number {
  const generation = (generations.get(index) ?? 0) + 1
  generations.set(index, generation)
  return generation
}

/**
 * Run every study instance a pane carries, sequentially: the pine
 * store's run state is global, so parallel runs would attach results
 * to the wrong instance. Runs feed on closed candles only, because a
 * forming bar would repaint the study under the user's cursor. A
 * replay cutoff additionally ends the series at the replay bar, so a
 * study in replay computes exactly what it would have live then.
 */
export async function runPaneStudies(
  index: number,
  pane: PaneState,
  token: string | undefined,
  cutoffMs?: number,
): Promise<void> {
  const pine = usePineStore()
  const generation = nextGeneration(index)
  const studies = studiesOfPane(pane)
  if (studies.length === 0) {
    return
  }
  if (inFlightPanes.has(index)) {
    pine.terminateWorker()
  }
  inFlightPanes.add(index)
  try {
    await runPass(index, pane, token, cutoffMs, generation, studies)
  } finally {
    inFlightPanes.delete(index)
  }
}

/**
 * Run ONE instance of a pane — the optimiser's live preview: a
 * trial applies to the affected instance only, and re-running
 * the pane's other studies for every trial would tax the chart
 * for a preview they are not part of. The pane handed in is the
 * caller's transient copy carrying the trial's inputs; this pass
 * writes nothing to the layout beyond the placement learning a
 * normal pass does, so a preview never persists — persistence
 * is the apply path's job, on finish or cancel.
 */
export async function runSinglePaneStudy(
  index: number,
  pane: PaneState,
  instanceId: string,
  token: string | undefined,
  cutoffMs?: number,
): Promise<void> {
  const pine = usePineStore()
  const generation = nextGeneration(index)
  const study = studiesOfPane(pane).find((entry) => entry.id === instanceId)
  if (study === undefined) {
    return
  }
  if (inFlightPanes.has(index)) {
    pine.terminateWorker()
  }
  inFlightPanes.add(index)
  try {
    await runPass(index, pane, token, cutoffMs, generation, [study])
  } finally {
    inFlightPanes.delete(index)
  }
}

async function runPass(
  index: number,
  pane: PaneState,
  token: string | undefined,
  cutoffMs: number | undefined,
  generation: number,
  studies: ReturnType<typeof studiesOfPane>,
): Promise<void> {
  const market = useMarketStore()
  const pine = usePineStore()
  const layout = useLayoutStore()
  await market.loadSeries(token, pane)
  if (generations.get(index) !== generation) {
    return
  }
  const pineTimeframe = toPineTimeframe(pane.timeframe)
  if (!pineTimeframe) {
    return
  }
  const barMs = timeframeMs(pane.timeframe) ?? 0
  const candles = closedRunCandles(market.seriesFor(pane), barMs, Date.now(), cutoffMs)
  if (candles.length === 0) {
    return
  }
  for (const study of studies) {
    const instanceId = study.id ?? LEGACY_STUDY_ID
    pine.setTargetPane(index)
    pine.markRunInstance(index, instanceId)
    await pine.run({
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
    if (generations.get(index) !== generation) {
      return
    }
    // Learn the placement the run declared into the stored instance,
    // so the pane cap and the MCP surface count from the layout alone.
    const applied = pine.appliedInstance(index, instanceId)
    if (applied && study.overlay === undefined && applied.result.meta) {
      const overlay = applied.result.meta.overlay === true
      layout.updatePane(index, {
        studies: studiesOfPane(layout.panes[index] ?? pane).map((entry) =>
          entry.id === instanceId ? { ...entry, overlay } : entry,
        ),
      })
    }
  }
}
