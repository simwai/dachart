import { type PineInputValue } from './pine-input-value.type.js'

// ---------------------------------------------------------------------------
// Candidate enumeration and selection (deterministic total order)

export interface WfoCandidate {
  /** Varied values only, keyed by input id. */
  readonly varied: Readonly<Record<string, PineInputValue>>
  /** The full input record the run used (base inputs + varied). */
  readonly inputs: Readonly<Record<string, PineInputValue>>
  /** Position of each varied value in its dimension's value list,
   * in dimension order — the tie-break tuple. */
  readonly tuple: readonly number[]
}
