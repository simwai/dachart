// The snapshot builder is where study outputs leave the owner's
// client: the test pins that a run's outputs are carried across and
// the script's source is not — the builder reads the source only to
// learn the declared scale.

import { describe, expect, it } from 'vitest'

import type { PaneState } from '../packages/shared/src/layout.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { buildShareSnapshot } from '../apps/web/src/pine/share-snapshot.js'
import { type AppliedStudy } from '../apps/web/src/stores/applied-study.interface.js'

const SOURCE =
  '//@version=5\nindicator("Ace", overlay=true, scale=scale.left)\nsecretLength = 34\nplot(close)\n'

const PANES: readonly PaneState[] = [
  {
    symbolId: 'BTCUSDT',
    source: 'bybit',
    timeframe: '4h',
    chartType: 'candles',
    studies: [{ name: 'Ace', source: SOURCE, id: 'ace-1' }],
  },
]

const RESULT: PineRunResult = {
  protocolVersion: 1,
  meta: { kind: 'strategy', title: 'Ace', overlay: true },
  inputs: [{ id: 'in_0', title: 'Length', type: 'integer', defaultValue: 34, currentValue: 34 }],
  properties: [],
  series: [
    {
      id: 'plot_0',
      title: 'Close',
      type: 'line',
      pane: 'main',
      data: [{ value: 100 }],
    },
  ],
  fills: [],
  drawings: [],
  drawingsTotal: 0,
  drawingsCapped: false,
  tables: [],
  trades: [],
  openPosition: undefined,
  summary: undefined,
  equity: [],
  errors: [],
  warnings: [],
  logs: [],
  logsTotal: 0,
  logsCapped: false,
  barsProcessed: 1,
  elapsedMs: 1,
}

const APPLIED: AppliedStudy = {
  id: 'ace-1',
  result: RESULT,
  candles: [{ time: 1_700_000_000_000, open: 1, high: 2, low: 1, close: 2, volume: 3 }],
}

describe('buildShareSnapshot', () => {
  it('carries outputs and declared scale, never the source', () => {
    const snapshot = buildShareSnapshot(PANES, () => APPLIED)
    const study = snapshot.panes[0]?.studies[0]
    expect(study?.instanceId).toBe('ace-1')
    expect(study?.declaredScale).toBe('left')
    expect(study?.series).toHaveLength(1)
    expect(study?.candles).toHaveLength(1)
    expect(study?.inputs[0]?.currentValue).toBe(34)
    const wire = JSON.stringify(snapshot)
    expect(wire).not.toContain('secretLength')
    expect(wire).not.toContain('plot(close)')
    expect(wire).not.toContain('@version')
  })

  it('publishes a study without a run as a name with empty outputs', () => {
    const snapshot = buildShareSnapshot(PANES, () => undefined)
    const study = snapshot.panes[0]?.studies[0]
    expect(study?.name).toBe('Ace')
    expect(study?.series).toEqual([])
    expect(study?.candles).toEqual([])
  })
})
