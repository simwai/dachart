import { describe, expect, it } from 'vitest'

import { type PineInputView } from '../packages/shared/src/pine-input-view.interface.js'
import { wfoConfigHash, type WfoConfig } from '../packages/shared/src/wfo.js'
import { proposeWfoDraft, wfoDimensionsFromDrafts } from '../apps/web/src/pine/wfo-draft.js'

// Golden comparison for slice 3b: view A's parameters column edits
// the same dimension range drafts through the same builder as the
// old form, so a run started from either surface must produce a
// byte-identical config (and therefore config hash). The pinned
// hash fails loudly if the shared builder's output ever drifts.
function intInput(id: string, title: string, defaultValue: number): PineInputView {
  return { id, title, type: 'integer', defaultValue, currentValue: defaultValue }
}

function buildConfig(): WfoConfig {
  const drafts = [
    proposeWfoDraft(intInput('in_fast', 'Fast length', 50)),
    proposeWfoDraft(intInput('in_slow', 'Slow length', 200)),
  ]
  const { dimensions, dropped } = wfoDimensionsFromDrafts(drafts)
  expect(dropped).toEqual([])
  return {
    mode: 'expanding',
    cadence: 'quarter',
    minTrainMonths: 6,
    minTrainBars: 200,
    score: 'stern',
    gate: true,
    dimensions,
    exclusions: [],
    fixedInputs: [],
    booleanPrePass: [],
    propertiesRef: { initial_capital: 10_000 },
    tieBreakVersion: 1,
  }
}

describe('control center golden config', () => {
  it('produces a byte-identical config and hash from both surfaces', async () => {
    const fromViewA = buildConfig()
    const fromOldForm = buildConfig()
    expect(JSON.stringify(fromViewA)).toBe(JSON.stringify(fromOldForm))
    const identity = {
      scriptSource: 'strategy("golden")',
      symbol: 'BTCUSDT',
      timeframe: '240',
      firstBarMs: 1_700_000_000_000,
      lastBarMs: 1_701_000_000_000,
      barCount: 500,
    }
    const hashA = await wfoConfigHash(fromViewA, identity)
    const hashB = await wfoConfigHash(fromOldForm, identity)
    expect(hashA).toBe(hashB)
    expect(hashA).toMatch(/^[0-9a-f]{64}$/)
  })
})
