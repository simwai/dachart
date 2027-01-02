import { type PineInputValue } from '@dachart/shared/pine-input-value.type.js'
import { type WfoValidation } from '@dachart/shared/wfo.js'

/**
 * What an optimisation hands to the chart to apply: the full
 * input record to write into the script instance's settings.
 * Applies happen DURING the run, not at its end (Simon's
 * live-apply rule, 2026-12-31): a single-window search applies
 * every new best the moment it is found, and a walk-forward run
 * applies each fold's winner as that fold completes — so the
 * trigger is 'new_best' and a walk-forward apply carries its
 * fold. The panel emits it; the chart view owns the layout
 * entry and the re-run, exactly as it owns every other instance
 * write-back. The settle (finish or cancel) never applies: by
 * then the applied state already is the best-so-far, and the
 * settle only releases the instance claim and posts its note.
 */
export interface WfoApplyRequest {
  readonly inputs: Readonly<Record<string, PineInputValue>>
  readonly validation: WfoValidation
  readonly trigger: 'new_best'
  /** The fold the applied set won, for a walk-forward apply. */
  readonly foldIndex?: number
}
