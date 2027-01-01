import { type DeclaredInputView } from './declared-input-view.interface.js'
import { type InputOverrideValue } from './results.js'

export interface McpStudyView {
  /** The study instance id: stable per applied instance, unique per pane. */
  readonly id: string
  readonly name: string
  readonly scriptId: string | null
  /** From the script's own declaration; null when the source no longer compiles. */
  readonly placement: 'overlay' | 'panel' | null
  readonly inputs: Readonly<Record<string, InputOverrideValue>>
  readonly declaredInputs: readonly DeclaredInputView[]
  /** Set when the stored source failed to compile during analysis. */
  readonly analysisError?: string
}
