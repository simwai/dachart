import { describe, expect, it } from 'vitest'

import {
  editorTargetSnapshot,
  shouldRerunForTargetChange,
} from '../apps/web/src/pine/editor-rerun.js'
import { type EditorTargetSnapshot } from '../apps/web/src/pine/editor-target-snapshot.interface.js'

const ETH = { source: 'bybit', symbolId: 'ETHUSDT', timeframe: '1m' }
const AAPL = { source: 'yahoo', symbolId: 'AAPL', timeframe: '1d' }

describe('shouldRerunForTargetChange', () => {
  it('never re-runs on a pane switch, however often the user switches back and forth', () => {
    // Regression: the editor's watcher keyed only on the targeted
    // pane's series, so switching from the ETH pane to the AAPL
    // pane looked like a series change and the re-run stacked
    // another copy of the editor's script onto the pane landed on.
    // Simulate the switch sequence against a model where a re-run
    // appends one study instance to the targeted pane: after any
    // number of switches each pane must still hold exactly the one
    // study it started with.
    const studiesPerPane: string[][] = [['ema-rsi'], ['ema-rsi']]
    let previous: EditorTargetSnapshot | undefined
    const visits = [ETH, AAPL, ETH, AAPL, ETH, AAPL, ETH]
    for (const pane of visits) {
      const paneIndex = pane === ETH ? 0 : 1
      const next = editorTargetSnapshot(paneIndex, pane)
      if (shouldRerunForTargetChange(previous, next)) {
        studiesPerPane[paneIndex]?.push('ema-rsi')
      }
      previous = next
    }
    expect(studiesPerPane[0]).toEqual(['ema-rsi'])
    expect(studiesPerPane[1]).toEqual(['ema-rsi'])
  })

  it("re-runs when the targeted pane's own series changes", () => {
    const before = editorTargetSnapshot(0, ETH)
    const symbolChanged = editorTargetSnapshot(0, { ...ETH, symbolId: 'BTCUSDT' })
    const timeframeChanged = editorTargetSnapshot(0, { ...ETH, timeframe: '15m' })
    const sourceChanged = editorTargetSnapshot(0, { ...ETH, source: 'okx' })
    expect(shouldRerunForTargetChange(before, symbolChanged)).toBe(true)
    expect(shouldRerunForTargetChange(before, timeframeChanged)).toBe(true)
    expect(shouldRerunForTargetChange(before, sourceChanged)).toBe(true)
  })

  it('does not re-run when nothing about the target changed', () => {
    const before = editorTargetSnapshot(1, AAPL)
    expect(shouldRerunForTargetChange(before, editorTargetSnapshot(1, AAPL))).toBe(false)
  })

  it('does not re-run for the first snapshot', () => {
    expect(shouldRerunForTargetChange(undefined, editorTargetSnapshot(0, ETH))).toBe(false)
    expect(shouldRerunForTargetChange(editorTargetSnapshot(0, ETH), undefined)).toBe(false)
  })
})
