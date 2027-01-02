import { type ComputedRef, type Ref } from 'vue'

import type { PaneStudyInstance } from '@dachart/shared/layout.js'

import { type PineInputValue } from '@dachart/shared/pine-input-value.type.js'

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
  /** Signed in: parameter sets live on the account, so the
   * load-last button only shows for a signed-in session. */
  readonly paramSetSignedIn: ComputedRef<boolean>
  /** The account holds at least one stored winner for the open
   * script and no optimisation is running: the load-last button
   * can do something. */
  readonly paramSetLoadAvailable: ComputedRef<boolean>
  /** Apply the newest stored winner for the open script in one
   * tap: its values land in the sheet and the instance re-runs. */
  readonly loadLastOptimisation: () => void
  /** The origin label of the parameter set standing on the open
   * instance because it was applied, when one stands. */
  readonly appliedParamSetLabel: ComputedRef<string | undefined>
  /** The warning line under the origin label, for origins that
   * carry one (a Community Best stand: a backtest result on past
   * data, not a promise). */
  readonly appliedParamSetWarning: ComputedRef<string | undefined>
  /** The applied set no longer matches the live values: the
   * user changed a value by hand after applying it. */
  readonly appliedParamSetModified: ComputedRef<boolean>
}
