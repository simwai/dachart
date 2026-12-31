import { type Drawing } from "./drawing.js"

// The public type keeps its readonly array (the web stores hold drawing
// sets as readonly data); the schema output is assignable to it, and the
// parse function below is type-checked against it, so the two cannot drift.
export interface DrawingSet {
  readonly drawings: readonly Drawing[]
}
