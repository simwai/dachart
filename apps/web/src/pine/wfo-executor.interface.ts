import { type PineRunRequest } from '@dachart/shared/pine-run-request.interface.js'
import { type PineRunResult } from '@dachart/shared/pine-run-result.interface.js'
import { type Result } from 'super-result'

/**
 * Walk-forward orchestration over an executor (the worker pool in
 * the app, an in-process runner in tests). The procedure is the
 * spec's §3.3 construction: a fold's train score comes from a run
 * over the series sliced at the fold boundary, the winner's OOS
 * measurement windows that run by entry time, and nothing from an
 * OOS window can reach a selection.
 */
export interface WfoExecutor {
  run(request: PineRunRequest): Promise<Result<PineRunResult, Error>>
}
