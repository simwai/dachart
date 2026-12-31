import { type WfoCandidate } from '@dachart/shared/wfo-candidate.js'
import { type WfoScoredCandidate } from '@dachart/shared/wfo-scored-candidate.js'

/**
 * Optional observers on a search run, fired from inside the fold
 * evaluation. They change nothing about the procedure — the same
 * candidates are proposed, scored and selected with or without
 * them — they only let the panel watch: `onTrialStart` names the
 * candidate about to be evaluated (the live-preview seam for a
 * single-window search), `onCandidateScored` names each scored
 * candidate as it lands (the panel's best-so-far tracking, which
 * is what an apply-on-cancel reads when the run itself can no
 * longer produce a record).
 */
export interface WfoRunHooks {
  readonly onTrialStart?: (foldIndex: number, candidate: WfoCandidate) => void
  readonly onCandidateScored?: (foldIndex: number, entry: WfoScoredCandidate) => void
}
