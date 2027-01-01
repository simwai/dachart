import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { type WfoDimension } from '../packages/shared/src/wfo.js'
import { type WfoPersistedTrial } from '../packages/shared/src/wfo-persisted-trial.interface.js'
import {
  buildParameterMap,
  createTrialBatcher,
  rankTrials,
  scatterPoints,
} from '../apps/web/src/pine/parameter-map.js'
import { DEFAULT_OPTIMISER_VIEW, isOptimiserView } from '../apps/web/src/optimiser-view.js'
import { useSettingsStore } from '../apps/web/src/stores/settings-store.js'

class FakeStorage {
  private _map = new Map<string, string>()

  getItem(key: string): string | null {
    return this._map.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this._map.set(key, value)
  }

  removeItem(key: string): void {
    this._map.delete(key)
  }

  clear(): void {
    this._map.clear()
  }
}

const storage = new FakeStorage()
const track = vi.fn()

beforeEach(() => {
  storage.clear()
  track.mockClear()
  vi.stubGlobal('window', {
    localStorage: storage,
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
    umami: { track },
  })
  vi.stubGlobal('localStorage', storage)
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('optimiser view preference', () => {
  it('defaults to the control center and guards values', () => {
    expect(DEFAULT_OPTIMISER_VIEW).toBe('control')
    expect(isOptimiserView('map')).toBe(true)
    expect(isOptimiserView('bogus')).toBe(false)
    const store = useSettingsStore()
    expect(store.optimiserView).toBe('control')
  })

  it('persists the choice and fires the event once per actual change', () => {
    const store = useSettingsStore()
    store.setOptimiserView('map')
    expect(store.optimiserView).toBe('map')
    expect(storage.getItem('dachart.settings.optimiserView')).toBe('map')
    store.setOptimiserView('map')
    store.setOptimiserView('nonsense')
    const calls = track.mock.calls.filter((call) => call[0] === 'optimiser_view_changed')
    expect(calls).toHaveLength(1)
    expect(calls[0]?.[1]).toEqual({ view: 'map' })
    setActivePinia(createPinia())
    expect(useSettingsStore().optimiserView).toBe('map')
  })

  it('falls back to the default on a stored invalid value', () => {
    storage.setItem('dachart.settings.optimiserView', 'bogus')
    setActivePinia(createPinia())
    expect(useSettingsStore().optimiserView).toBe('control')
  })
})

const dimensions: WfoDimension[] = [
  { inputId: 'fast', kind: 'int', values: [9, 21] },
  { inputId: 'slow', kind: 'int', values: [50, 100] },
]

function trial(fast: number, slow: number, score: number | null): WfoPersistedTrial {
  return { varied: { fast, slow }, tuple: [fast, slow], score, metrics: null }
}

describe('parameter map model', () => {
  it('aggregates the best score per cell and leaves untested pairs empty', () => {
    const trials = [trial(9, 50, 1), trial(9, 50, 5), trial(21, 100, 3)]
    const model = buildParameterMap(trials, dimensions, 'fast', 'slow')
    const cell = model.cells.find((entry) => entry.xIndex === 0 && entry.yIndex === 0)
    expect(cell?.best?.score).toBe(5)
    expect(cell?.count).toBe(2)
    const untested = model.cells.find((entry) => entry.xIndex === 1 && entry.yIndex === 0)
    expect(untested?.best).toBeNull()
    expect(model.best?.score).toBe(5)
    expect(model.minScore).toBe(1)
    expect(model.maxScore).toBe(5)
  })

  it('bins an axis with more than 32 values and labels the range', () => {
    const wide: WfoDimension[] = [
      { inputId: 'len', kind: 'int', values: Array.from({ length: 64 }, (_v, i) => i + 1) },
    ]
    const model = buildParameterMap([trial(0, 0, 1)], wide, 'len', 'len')
    expect(model.xBins.length).toBeLessThanOrEqual(32)
    expect(model.xBins[0]?.label).toContain('–')
  })

  it('degrades to a 1-D strip with exactly one varied dimension', () => {
    const single: WfoDimension[] = [{ inputId: 'fast', kind: 'int', values: [9, 21] }]
    const model = buildParameterMap(
      [
        { varied: { fast: 9 }, tuple: [0], score: 2, metrics: null },
        { varied: { fast: 21 }, tuple: [1], score: 4, metrics: null },
      ],
      single,
      'fast',
      'fast',
    )
    expect(model.yBins).toHaveLength(1)
    expect(model.cells).toHaveLength(2)
    expect(model.cells[1]?.best?.score).toBe(4)
  })

  it('keeps categorical axes in value-list order', () => {
    const categorical: WfoDimension[] = [
      { inputId: 'mode', kind: 'categorical', values: ['b-mode', 'a-mode'] },
      { inputId: 'fast', kind: 'int', values: [9] },
    ]
    const model = buildParameterMap(
      [{ varied: { mode: 'a-mode', fast: 9 }, tuple: [1, 0], score: 1, metrics: null }],
      categorical,
      'mode',
      'fast',
    )
    expect(model.xBins.map((bin) => bin.label)).toEqual(['b-mode', 'a-mode'])
    expect(model.cells.find((entry) => entry.xIndex === 1)?.best?.score).toBe(1)
  })

  it('ranks trials by score and marks the top 10 percent in the scatter', () => {
    const trials: WfoPersistedTrial[] = []
    for (let i = 0; i < 20; i += 1) {
      trials.push(trial(i, 50, i))
    }
    expect(rankTrials(trials)[0]?.score).toBe(19)
    const points = scatterPoints(trials, dimensions, 'fast')
    expect(points.filter((point) => point.top)).toHaveLength(2)
    expect(points.every((point) => point.x >= 0)).toBe(true)
  })

  it('batches a 2500-trial stream instead of flushing per trial', () => {
    const batcher = createTrialBatcher(0)
    let flushes = 0
    let flushed = 0
    for (let i = 0; i < 2500; i += 1) {
      batcher.push(trial(i, 50, i))
      const out = batcher.flushDue(Math.floor(i / 100) * 100)
      if (out !== null) {
        flushes += 1
        flushed += out.length
      }
    }
    const tail = batcher.flushDue(10_000)
    if (tail !== null) {
      flushes += 1
      flushed += tail.length
    }
    expect(flushed).toBe(2500)
    expect(flushes).toBeLessThan(25)
  })
})
