import { type PineInputView } from '@dachart/shared/pine-input-view.interface.js'

/**
 * A boolean input's space-draft row: the static on/off pair scores
 * measured at the defaults point, once the pair test has run.
 */
export interface WfoBoolDraft {
  readonly input: PineInputView
  pair: { onScore: number; offScore: number; delta: number } | undefined
  pairFailed: boolean
  testing: boolean
}
