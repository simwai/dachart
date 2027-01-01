import { type DeclaredInputView } from '@dachart/shared/declared-input-view.interface.js'

import { type ScriptAnalysisError } from './script-analysis-error.interface.js'

export interface ScriptAnalysis {
  /** Engine kind: "study" | "indicator" | "strategy" | "library"; undefined when unknown. */
  readonly kind: string | undefined
  readonly title: string | undefined
  /** The script's own overlay declaration; undefined when there is no meta. */
  readonly overlay: boolean | undefined
  readonly inputs: readonly DeclaredInputView[]
  /** Compile errors only (severity "error"); warnings are not the caller's problem here. */
  readonly errors: readonly ScriptAnalysisError[]
}
