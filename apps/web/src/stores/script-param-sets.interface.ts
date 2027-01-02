import { type ParamSetRunView } from '@dachart/shared/param-set-run-view.interface.js'
import { type ParamSetView } from '@dachart/shared/param-set-view.interface.js'

/** Everything the account holds for one script: the run history
 * (newest run first) and the named sets (newest first). */
export interface ScriptParamSets {
  readonly runs: readonly ParamSetRunView[]
  readonly sets: readonly ParamSetView[]
}
