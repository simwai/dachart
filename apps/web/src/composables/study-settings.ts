import { type ComputedRef, type Ref } from 'vue'

import type { PaneStudyInstance } from '@dachart/shared/layout.js'

import { type PineInputValue } from '@dachart/shared/pine.js'

export interface StudySettings {
  readonly settingsOpen: Ref<boolean>
  readonly settingsStudy: ComputedRef<PaneStudyInstance | undefined>
  readonly openStudySettings: (instanceId: string) => Promise<void>
  readonly onEditStudyInEditor: () => void
  readonly onStudyInputChange: (id: string, value: PineInputValue) => void
  /** Restore the script's declared default input values (the
   * settings sheet's reset button): the optimised or manual
   * values are replaced by the defaults and the instance
   * re-runs and writes back like any settings change. */
  readonly resetStudyInputsToDefaults: () => void
  /** True while an optimisation job runs on the open instance:
   * its manual settings edits are suspended for the run's live
   * preview, so the sheet renders read-only. */
  readonly optimiserActive: ComputedRef<boolean>
}
