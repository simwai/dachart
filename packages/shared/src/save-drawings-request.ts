import { type Drawing } from "./drawing.js"

// The public type keeps the readonly drawings array (see DrawingSet); the
// schema output is assignable to it, and the API reader is type-checked
// against it, so the two cannot drift.
export interface SaveDrawingsRequest {
  readonly drawings: readonly Drawing[]
}
