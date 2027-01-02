import { type PineInputValue } from '@dachart/shared/pine-input-value.type.js'
import { type PineInputView } from '@dachart/shared/pine-input-view.interface.js'

/**
 * A categorical input's space-draft row: the input is held at one
 * fixed value while the numeric dimensions are searched.
 */
export interface WfoCatDraft {
  readonly input: PineInputView
  value: PineInputValue
}
