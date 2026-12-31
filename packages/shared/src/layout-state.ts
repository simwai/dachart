import { type PaneState } from "./layout.js"

// The public type keeps its readonly array (the web stores hold layout
// states as readonly data); the schema output is assignable to it, and the
// parse function below is type-checked against it, so the two cannot drift.
export interface LayoutState {
  readonly panes: readonly PaneState[]
}
