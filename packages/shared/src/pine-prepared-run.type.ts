import type { Compiled, Session } from 'openpinescript'

import { type MaxBarsBackViolation } from './max-bars-back-violation.interface.js'
import { type PineInputValue } from './pine-input-value.type.js'
import { type PinePropertyView } from './pine-property-view.interface.js'
import { type TesterProperties } from './tester-properties.js'

/**
 * A run with everything except the execution done: the session is
 * created, the chart is set from the request's derived symbol facts,
 * the host data is provided and the source is compiled, so executing
 * is setInputs + runHistory. `runPineScript` prepares and executes in
 * one call; the session runner (pine-session-runner.ts) prepares once
 * per batch and executes per candidate — the split exists so the two
 * can never drift apart in how a run is set up.
 *
 * The failure variants carry what the execution needs to reproduce
 * the single-run result for every candidate of the batch: a script
 * that does not compile fails every candidate identically.
 */
export type PreparedPineRun =
  | {
      readonly kind: 'ready'
      readonly session: Session
      readonly compiled: Compiled
      /** The property rows the result reports (overrides folded in). */
      readonly propertyViews: readonly PinePropertyView[]
      /** The property overrides the execution applies before running. */
      readonly appliedProperties: TesterProperties
      /** The input ids a request may override (every non-source input). */
      readonly overridableIds: ReadonlySet<string>
      /**
       * Every overridable input's declared default, where the default
       * is a plain scalar. A reused session keeps the previous
       * candidate's values, so a batch execution re-seeds all of them
       * per run — a value absent here could otherwise leak from one
       * candidate into the next. An input whose default is not a
       * scalar (an `na` defval) has no entry; the session runner reads
       * that absence as "not reusable" and prepares fresh per run.
       */
      readonly inputDefaults: Readonly<Record<string, PineInputValue>>
    }
  | {
      readonly kind: 'parse-failure'
      readonly error: unknown
    }
  | {
      readonly kind: 'compile-errors'
      readonly compiled: Compiled
      readonly propertyViews: readonly PinePropertyView[]
    }
  | {
      readonly kind: 'max-bars-back'
      readonly compiled: Compiled
      readonly propertyViews: readonly PinePropertyView[]
      readonly violation: MaxBarsBackViolation
    }
