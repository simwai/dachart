import { type PineInputView } from "@dachart/shared/pine-input-view.js"
import { type WfoRestoredRange } from "./wfo-restored-range.js"

export interface WfoDimDraft {
  readonly input: PineInputView
  included: boolean
  min: number
  max: number
  stepMode: "linear" | "fibonacci"
  step: number
  restored: WfoRestoredRange | undefined
}
