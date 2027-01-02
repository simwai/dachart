import type { Drawing } from '@dachart/shared/drawing.js'
import { type DrawingHistory } from './drawing-history.interface'

/**
 * How many drawing steps one layout remembers. A step is a whole-set
 * snapshot, and a layout holds at most a few hundred small drawings,
 * so the cap bounds memory while staying far beyond the depth any
 * real editing session undoes.
 */
export const MAX_DRAWING_HISTORY_STEPS = 100

export function createDrawingHistory(): DrawingHistory {
  let _past: Array<readonly Drawing[]> = []
  let _future: Array<readonly Drawing[]> = []
  let _groupDepth = 0
  let _groupBase: readonly Drawing[] | undefined

  function _pushPast(snapshot: readonly Drawing[]): void {
    _past.push(snapshot)
    if (_past.length > MAX_DRAWING_HISTORY_STEPS) {
      // The oldest steps fall off the bottom: undo simply stops
      // earlier instead of the stack growing without bound.
      _past.splice(0, _past.length - MAX_DRAWING_HISTORY_STEPS)
    }
  }

  return {
    get canUndo(): boolean {
      return _past.length > 0
    },
    get canRedo(): boolean {
      return _future.length > 0
    },
    get undoDepth(): number {
      return _past.length
    },
    get redoDepth(): number {
      return _future.length
    },
    record(current: readonly Drawing[]): void {
      if (_groupDepth > 0) {
        // Inside a group only the first mutation's snapshot counts;
        // the rest of the gesture must not add steps of its own.
        if (_groupBase === undefined) {
          _groupBase = current
          _future = []
        }
        return
      }
      _pushPast(current)
      _future = []
    },
    beginGroup(): void {
      _groupDepth += 1
    },
    endGroup(): void {
      if (_groupDepth === 0) {
        return
      }
      _groupDepth -= 1
      if (_groupDepth === 0 && _groupBase !== undefined) {
        _pushPast(_groupBase)
        _groupBase = undefined
      }
    },
    undo(current: readonly Drawing[]): readonly Drawing[] | undefined {
      const previous = _past.pop()
      if (previous === undefined) {
        return undefined
      }
      _future.push(current)
      return previous
    },
    redo(current: readonly Drawing[]): readonly Drawing[] | undefined {
      const next = _future.pop()
      if (next === undefined) {
        return undefined
      }
      _pushPast(current)
      return next
    },
    reset(): void {
      _past = []
      _future = []
      _groupDepth = 0
      _groupBase = undefined
    },
  }
}
