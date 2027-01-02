import { type PineInputView } from '@dachart/shared/pine-input-view.interface.js'
import { type PinePropertyView } from '@dachart/shared/pine-property-view.interface.js'

export interface ScriptInspection {
  readonly kind: string | undefined
  readonly title: string | undefined
  readonly currency: string | undefined
  readonly inputs: readonly PineInputView[]
  readonly properties: readonly PinePropertyView[]
  readonly errors: readonly string[]
}
