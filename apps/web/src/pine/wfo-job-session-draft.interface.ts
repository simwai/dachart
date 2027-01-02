import type {
  WfoCadence,
  WfoPreset,
  WfoScoreKind,
  WfoSearch,
  WfoValidation,
} from '@dachart/shared/wfo.js'

import { type WfoBoolDraft } from './wfo-bool-draft.interface.js'
import { type WfoCatDraft } from './wfo-cat-draft.interface.js'
import { type WfoDimDraft } from './wfo-dim-draft.interface.js'
import { type WfoFitAdjustment } from './wfo-fit-adjustment.interface.js'

/**
 * The space draft a panel builds from one instance's props when it
 * first binds to that instance; the session factory stores the
 * values as the session's draft refs.
 */
export interface WfoJobSessionDraft {
  readonly cadence: WfoCadence
  readonly minTrainMonths: number
  readonly score: WfoScoreKind
  readonly gate: boolean
  readonly validation: WfoValidation
  readonly search: WfoSearch
  readonly budget: number
  readonly seed: number
  readonly presetNotice: WfoPreset | undefined
  readonly dimDrafts: WfoDimDraft[]
  readonly catDrafts: WfoCatDraft[]
  readonly boolDrafts: WfoBoolDraft[]
  readonly autoFit: readonly WfoFitAdjustment[]
  readonly scriptKey: string | undefined
}
