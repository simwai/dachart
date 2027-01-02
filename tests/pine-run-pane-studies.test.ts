import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Candle } from '../packages/shared/src/candle.interface.js'
import type { PaneState } from '../packages/shared/src/layout.js'
import { type PineRunRequest } from '../packages/shared/src/pine-run-request.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'

// The stores are replaced wholesale: the runner's contract is which
// runs it issues, with which candles, and what it writes back — the
// stores themselves are covered by their own tests.
const harness = vi.hoisted(() => ({
  candles: [] as Candle[],
  panes: [] as PaneState[],
  runs: [] as PineRunRequest[],
  marked: [] as string[],
  updates: [] as Array<{ index: number; patch: Partial<PaneState> }>,
  runGate: null as Promise<void> | null,
  appliedOverlay: true,
  terminated: 0,
  appliedError: null as string | null,
}))

vi.mock('../apps/web/src/stores/market-store', () => ({
  useMarketStore: () => ({
    loadSeries: async (): Promise<void> => {},
    seriesFor: (): readonly Candle[] => harness.candles,
  }),
}))

vi.mock('../apps/web/src/stores/pine-store', () => ({
  usePineStore: () => ({
    setTargetPane: (): void => {},
    markRunInstance: (_index: number, instanceId: string): void => {
      harness.marked.push(instanceId)
    },
    run: async (request: PineRunRequest): Promise<void> => {
      harness.runs.push(request)
      if (harness.runGate) {
        await harness.runGate
      }
    },
    terminateWorker: (): void => {
      harness.terminated += 1
    },
    appliedInstance: (_index: number, instanceId: string) => ({
      id: instanceId,
      result: {
        protocolVersion: 1,
        meta: { kind: 'indicator', title: 'Study', overlay: harness.appliedOverlay },
        inputs: [],
        properties: [],
        series: [],
        fills: [],
        drawings: [],
        drawingsTotal: 0,
        drawingsCapped: false,
        tables: [],
        trades: [],
        openPosition: undefined,
        summary: undefined,
        errors:
          harness.appliedError === null
            ? []
            : [
                {
                  phase: 'runtime' as const,
                  message: harness.appliedError,
                  severity: 'error' as const,
                },
              ],
      } satisfies PineRunResult,
      candles: [],
    }),
    clearAppliedFor: (): void => {},
  }),
}))

vi.mock('../apps/web/src/stores/layout-store', () => ({
  useLayoutStore: () => ({
    panes: harness.panes,
    updatePane: (index: number, patch: Partial<PaneState>): void => {
      harness.updates.push({ index, patch })
    },
  }),
}))

import { runPaneStudies } from '../apps/web/src/pine/run-pane-studies'

const HOUR = 3_600_000
const FOUR_HOURS = 4 * HOUR

function candle(timeMs: number, close: number): Candle {
  return {
    timeMs,
    open: close,
    high: close + 1,
    low: close - 1,
    close,
    volume: 10,
    symbolId: 'BTCUSDT',
    timeframe: '4h',
    source: 'bybit',
  }
}

function paneWithStudies(): PaneState {
  return {
    symbolId: 'BTCUSDT',
    source: 'bybit',
    timeframe: '4h',
    chartType: 'candles',
    studies: [
      { name: 'First', source: '// first' },
      {
        id: 'second-id',
        name: 'Second',
        source: '// second',
        inputs: { length: 21 },
        overlay: false,
      },
    ],
  }
}

describe('runPaneStudies', () => {
  beforeEach(() => {
    const now = Date.now()
    harness.candles = [
      candle(now - 3 * FOUR_HOURS, 100),
      candle(now - 2 * FOUR_HOURS, 101),
      candle(now - FOUR_HOURS, 102),
      // Still forming: its close time lies in the future.
      candle(now, 103),
    ]
    harness.panes = [paneWithStudies()]
    harness.runs = []
    harness.marked = []
    harness.updates = []
    harness.runGate = null
    harness.appliedOverlay = true
    harness.terminated = 0
    harness.appliedError = null
  })

  it("runs every instance on the closed candles of the pane's timeframe", async () => {
    await runPaneStudies(0, paneWithStudies(), 'token')

    expect(harness.runs).toHaveLength(2)
    expect(harness.marked).toEqual(['legacy', 'second-id'])
    for (const run of harness.runs) {
      expect(run.symbol).toBe('BTCUSDT')
      expect(run.timeframe).toBe('240')
      expect(run.candles).toHaveLength(3)
      expect(run.candles.map((bar) => bar.close)).toEqual([100, 101, 102])
    }
    expect(harness.runs[1]?.inputs).toEqual({ length: 21 })
  })

  it('learns the declared overlay placement back into the layout', async () => {
    await runPaneStudies(0, paneWithStudies(), 'token')

    expect(harness.updates).toHaveLength(1)
    const studies = harness.updates[0]?.patch.studies ?? []
    expect(studies.find((study) => study.id === 'legacy')?.overlay).toBe(true)
    expect(studies.find((study) => study.id === 'second-id')?.overlay).toBe(false)
  })

  it('abandons an in-flight pass when a newer pass starts for the pane', async () => {
    let release: () => void = () => {}
    harness.runGate = new Promise<void>((resolve) => {
      release = resolve
    })
    const stale = runPaneStudies(0, paneWithStudies(), 'token')
    // Let the first pass reach its first (gated) run before superseding it.
    await vi.waitFor(() => {
      expect(harness.runs).toHaveLength(1)
    })
    harness.runGate = null
    await runPaneStudies(0, paneWithStudies(), 'token')
    release()
    await stale

    // One run from the superseded pass, two from the current one: the
    // stale pass must not go on to run its second instance.
    expect(harness.runs).toHaveLength(3)
    expect(harness.marked).toEqual(['legacy', 'legacy', 'second-id'])
  })

  it('terminates the worker when a new pass supersedes an in-flight one', async () => {
    let release: () => void = () => {}
    harness.runGate = new Promise<void>((resolve) => {
      release = resolve
    })
    const stale = runPaneStudies(0, paneWithStudies(), 'token')
    await vi.waitFor(() => {
      expect(harness.runs).toHaveLength(1)
    })
    harness.runGate = null
    await runPaneStudies(0, paneWithStudies(), 'token')
    release()
    await stale

    // The stale pass's posted job still occupies the single worker;
    // the superseding pass must kill it instead of queueing behind
    // it, or a slow script loads again and again and never settles.
    expect(harness.terminated).toBe(1)
  })

  it('leaves the worker alone when no pass is in flight', async () => {
    await runPaneStudies(0, paneWithStudies(), 'token')
    await runPaneStudies(0, paneWithStudies(), 'token')
    expect(harness.terminated).toBe(0)
  })

  it('runs an errored study exactly once and lets the pass end', async () => {
    harness.appliedError = "In 'array.get()' function. Index 5 is out of bounds."
    await runPaneStudies(0, paneWithStudies(), 'token')
    // Both instances ran once; the error result terminates the pass
    // instead of re-triggering the failing study.
    expect(harness.runs).toHaveLength(2)
    expect(harness.terminated).toBe(0)
  })

  it('does nothing for a pane without studies', async () => {
    const pane: PaneState = {
      symbolId: 'BTCUSDT',
      source: 'bybit',
      timeframe: '4h',
      chartType: 'candles',
    }
    await runPaneStudies(0, pane, 'token')
    expect(harness.runs).toHaveLength(0)
  })
})
