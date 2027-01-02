import { type ParamSetRunView } from './param-set-run-view.interface.js'
import { type ParamSetView } from './param-set-view.interface.js'

/**
 * Everything an account holds for one script: the automatic run
 * history (newest first, at most 20 entries) and the named sets
 * the user kept (newest first). One response for both because the
 * apply surfaces always show them together.
 */
export interface ParamSetsResponse {
  readonly runs: readonly ParamSetRunView[]
  readonly sets: readonly ParamSetView[]
}
