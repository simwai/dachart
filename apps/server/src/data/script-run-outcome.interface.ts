import { type ScriptAlertCondition } from './script-alert-condition.interface.js'
import { type ScriptAlertFiring } from './script-alert-firing.interface.js'

export interface ScriptRunOutcome {
  readonly conditions: readonly ScriptAlertCondition[]
  readonly firings: readonly ScriptAlertFiring[]
  readonly errors: readonly string[]
  /** The run's warnings verbatim; the host-data two-pass reads its missing series from them. */
  readonly warnings: readonly string[]
}
