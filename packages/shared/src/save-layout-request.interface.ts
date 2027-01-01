import { type LayoutState } from './layout-state.interface.js'

// The public type keeps the readonly layout state (see LayoutState); the
// schema output is assignable to it, and the API reader is type-checked
// against it, so the two cannot drift.
export interface SaveLayoutRequest {
  readonly name: string
  readonly state: LayoutState
}
