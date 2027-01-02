import { type PineDebugResult } from './pine-debug-result.interface.js'
import { type PineRunResult } from './pine-run-result.interface.js'

export type PineWorkerResponse =
  | { readonly kind: 'result'; readonly id: number; readonly result: PineRunResult }
  | { readonly kind: 'debug-result'; readonly id: number; readonly result: PineDebugResult }
  | { readonly kind: 'failure'; readonly id: number; readonly message: string }
