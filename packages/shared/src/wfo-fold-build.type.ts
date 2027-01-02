import { type WfoFold } from './wfo-fold.interface.js'

export type WfoFoldBuild =
  | {
      readonly status: 'ok'
      readonly folds: readonly WfoFold[]
      /** Where measurement actually ends, after a dropped tail. */
      readonly effectiveEndMs: number
      readonly droppedTail: boolean
    }
  | { readonly status: 'too-short'; readonly spanMonths: number; readonly neededMonths: number }
