import { type PineDebugRequest } from './pine-debug-request.interface.js'
import { type PineRunRequest } from './pine-run-request.interface.js'

export type PineWorkerRequest =
  | { readonly kind: 'run'; readonly id: number; readonly request: PineRunRequest }
  | { readonly kind: 'debug'; readonly id: number; readonly request: PineDebugRequest }
