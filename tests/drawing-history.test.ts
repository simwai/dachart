import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import type { Drawing } from '../packages/shared/src/drawing.js'
import {
  createDrawingHistory,
  MAX_DRAWING_HISTORY_STEPS,
} from '../apps/web/src/drawings/create-drawing-history.js'
import { type DrawingHistory } from '../apps/web/src/drawings/drawing-history.interface.js'
import { useDrawingStore } from '../apps/web/src/stores/drawing-store.js'

function line(id: string, paneIndex = 0, price = 100): Drawing {
  return {
    id,
    paneIndex,
    kind: 'trendline',
    anchors: [
      { timeMs: 1_700_000_000_000, price },
      { timeMs: 1_700_003_600_000, price: price + 10 },
    ],
    color: '#9a8ac6',
  }
}

function ids(set: readonly Drawing[]): string[] {
  return set.map((drawing) => drawing.id)
}

describe('createDrawingHistory', () => {
  it('starts empty: nothing to undo or redo', () => {
    const history = createDrawingHistory()
    expect(history.canUndo).toBe(false)
    expect(history.canRedo).toBe(false)
    expect(history.undo([])).toBeUndefined()
    expect(history.redo([])).toBeUndefined()
  })

  it('undo restores the exact prior set and redo reapplies it', () => {
    const history = createDrawingHistory()
    const empty: readonly Drawing[] = []
    const one = [line('a')]
    const two = [line('a'), line('b')]
    history.record(empty)
    history.record(one)
    expect(history.canUndo).toBe(true)
    expect(history.undoDepth).toBe(2)

    expect(history.undo(two)).toEqual(one)
    expect(history.canRedo).toBe(true)
    expect(history.undo(one)).toEqual(empty)
    expect(history.canUndo).toBe(false)

    expect(history.redo(empty)).toEqual(one)
    expect(history.redo(one)).toEqual(two)
    expect(history.canRedo).toBe(false)
    expect(history.canUndo).toBe(true)
  })

  it('a new record after an undo clears the redo stack', () => {
    const history = createDrawingHistory()
    const empty: readonly Drawing[] = []
    const one = [line('a')]
    history.record(empty)
    expect(history.undo(one)).toEqual(empty)
    expect(history.canRedo).toBe(true)
    history.record(empty)
    expect(history.canRedo).toBe(false)
    expect(history.redo(one)).toBeUndefined()
  })

  it('a group collapses its mutations into a single step', () => {
    const history = createDrawingHistory()
    const before = [line('a'), line('b'), line('c')]
    history.beginGroup()
    history.record(before)
    history.record([line('a'), line('b')])
    history.record([line('a')])
    history.endGroup()
    expect(history.undoDepth).toBe(1)
    expect(history.undo([line('a')])).toEqual(before)
    expect(history.canUndo).toBe(false)
    expect(history.redo(before)).toEqual([line('a')])
  })

  it('a group with no mutation inside records no step', () => {
    const history = createDrawingHistory()
    history.beginGroup()
    history.endGroup()
    expect(history.canUndo).toBe(false)
    expect(history.undoDepth).toBe(0)
  })

  it('nested groups still collapse into one step, and a stray end is a no-op', () => {
    const history = createDrawingHistory()
    const before = [line('a'), line('b')]
    history.endGroup()
    expect(history.canUndo).toBe(false)
    history.beginGroup()
    history.beginGroup()
    history.record(before)
    history.endGroup()
    history.record([line('a')])
    history.endGroup()
    expect(history.undoDepth).toBe(1)
    expect(history.undo([line('a')])).toEqual(before)
  })

  it('caps the stack: the oldest steps fall off, depth never exceeds the cap', () => {
    const history = createDrawingHistory()
    const sets: Array<readonly Drawing[]> = [[]]
    for (let step = 1; step <= MAX_DRAWING_HISTORY_STEPS + 5; step += 1) {
      const previous = sets[sets.length - 1] ?? []
      history.record(previous)
      sets.push([...previous, line(`d${step}`)])
    }
    expect(history.undoDepth).toBe(MAX_DRAWING_HISTORY_STEPS)
    let current: readonly Drawing[] = sets[sets.length - 1] ?? []
    for (let count = 0; count < MAX_DRAWING_HISTORY_STEPS; count += 1) {
      const restored = history.undo(current)
      if (restored === undefined) {
        throw new Error('undo ran dry before the cap was exhausted')
      }
      current = restored
    }
    expect(history.canUndo).toBe(false)
    // The five oldest steps fell off: the floor is the set as it was
    // after step 5, not the empty set.
    expect(ids(current)).toEqual(['d1', 'd2', 'd3', 'd4', 'd5'])
  })

  it('reset clears both stacks and any open group', () => {
    const history: DrawingHistory = createDrawingHistory()
    history.record([])
    history.beginGroup()
    history.record([line('a')])
    history.reset()
    expect(history.canUndo).toBe(false)
    expect(history.canRedo).toBe(false)
    history.endGroup()
    expect(history.canUndo).toBe(false)
  })
})

describe('drawing store history', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('add is one step: undo removes the drawing, redo brings it back', () => {
    const store = useDrawingStore()
    expect(store.canUndo).toBe(false)
    expect(store.canRedo).toBe(false)
    store.addDrawing(line('a'))
    expect(store.canUndo).toBe(true)
    store.undo()
    expect(store.drawings).toEqual([])
    expect(store.canUndo).toBe(false)
    expect(store.canRedo).toBe(true)
    store.redo()
    expect(ids(store.drawings)).toEqual(['a'])
    expect(store.canRedo).toBe(false)
  })

  it('a drag update is one step and restores the pre-drag geometry exactly', () => {
    const store = useDrawingStore()
    const original = line('a', 0, 100)
    store.addDrawing(original)
    const moved = line('a', 0, 130)
    store.updateDrawing(moved)
    expect(store.drawings).toEqual([moved])
    store.undo()
    expect(store.drawings).toEqual([original])
    store.redo()
    expect(store.drawings).toEqual([moved])
  })

  it('an update that changes nothing records no step', () => {
    const store = useDrawingStore()
    const original = line('a')
    store.addDrawing(original)
    store.updateDrawing({ ...original })
    store.updateDrawing(line('missing'))
    store.undo()
    // The only step on the stack is the add itself.
    expect(store.drawings).toEqual([])
    expect(store.canUndo).toBe(false)
  })

  it('delete is one step; deleting an unknown id records nothing', () => {
    const store = useDrawingStore()
    store.addDrawing(line('a'))
    store.addDrawing(line('b'))
    store.removeDrawing('missing')
    store.removeDrawing('a')
    expect(ids(store.drawings)).toEqual(['b'])
    store.undo()
    expect(ids(store.drawings)).toEqual(['a', 'b'])
  })

  it('an eraser batch of removals is a single step', () => {
    const store = useDrawingStore()
    store.addDrawing(line('a'))
    store.addDrawing(line('b'))
    store.addDrawing(line('c'))
    store.beginDrawingBatch()
    store.removeDrawing('a')
    store.removeDrawing('c')
    store.endDrawingBatch()
    expect(ids(store.drawings)).toEqual(['b'])
    store.undo()
    expect(ids(store.drawings)).toEqual(['a', 'b', 'c'])
    store.redo()
    expect(ids(store.drawings)).toEqual(['b'])
  })

  it('delete-all in a pane is one step and leaves other panes alone', () => {
    const store = useDrawingStore()
    store.addDrawing(line('a', 0))
    store.addDrawing(line('b', 0))
    store.addDrawing(line('c', 1))
    store.removeAllInPane(0)
    expect(ids(store.drawings)).toEqual(['c'])
    store.undo()
    expect(ids(store.drawings)).toEqual(['a', 'b', 'c'])
  })

  it('a fresh edit after an undo clears the redo stack', () => {
    const store = useDrawingStore()
    store.addDrawing(line('a'))
    store.undo()
    expect(store.canRedo).toBe(true)
    store.addDrawing(line('b'))
    expect(store.canRedo).toBe(false)
    expect(ids(store.drawings)).toEqual(['b'])
  })

  it('undo drops a selection whose drawing no longer exists', () => {
    const store = useDrawingStore()
    store.addDrawing(line('a'))
    expect(store.selectedId).toBe('a')
    store.undo()
    expect(store.selectedId).toBeUndefined()
  })
})
