import { type PineInputView } from "@dachart/shared/pine-input-view.js"
import { type PinePropertyView } from "@dachart/shared/pine-property-view.js"

export interface ScriptInspection {
  readonly kind: string | undefined
  readonly title: string | undefined
  readonly currency: string | undefined
  readonly inputs: readonly PineInputView[]
  readonly properties: readonly PinePropertyView[]
  readonly errors: readonly string[]
}
