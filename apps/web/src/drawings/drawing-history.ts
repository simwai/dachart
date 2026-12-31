import type { Drawing } from "@dachart/shared/drawing.js"

/**
 * Undo/redo over whole drawing sets, snapshot based: the store records
 * the set as it is BEFORE each user-level action, so undo is a plain
 * restore and never needs inverse operations per drawing kind. Drawing
 * sets are immutable in the store (every edit builds a new array), so
 * snapshots are references, not copies.
 *
 * A group collapses every mutation between beginGroup and endGroup
 * into the single snapshot taken at the group's first mutation: one
 * eraser stroke emits one removal per drawing it wipes, but it is one
 * user action and must undo as one step.
 */
export interface DrawingHistory {
  readonly canUndo: boolean
  readonly canRedo: boolean
  readonly undoDepth: number
  readonly redoDepth: number
  /** Snapshot the set as it stands before a mutation is applied. */
  record(current: readonly Drawing[]): void
  beginGroup(): void
  endGroup(): void
  /** The set to restore, or undefined when there is nothing to undo. */
  undo(current: readonly Drawing[]): readonly Drawing[] | undefined
  /** The set to restore, or undefined when there is nothing to redo. */
  redo(current: readonly Drawing[]): readonly Drawing[] | undefined
  reset(): void
}
