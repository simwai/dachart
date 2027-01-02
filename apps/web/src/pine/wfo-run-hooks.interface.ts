import { type PineInputValue } from '@dachart/shared/pine-input-value.type.js'
import { type WfoCandidate } from '@dachart/shared/wfo-candidate.interface.js'
import { type WfoScoredCandidate } from '@dachart/shared/wfo-scored-candidate.interface.js'

/**
 * Optional observers on a search run, fired from inside the fold
 * evaluation. They change nothing about the procedure — the same
 * candidates are proposed, scored and selected with or without
 * them — they only let the panel watch and act: `onTrialStart`
 * names the candidate about to be evaluated (the live-preview
 * seam for a single-window search), `onCandidateScored` names
 * each scored candidate as it lands (the panel's best-so-far
 * tracking, whose new bests a single-window search applies the
 * moment they are found), and `onFoldWinner` names a
 * walk-forward fold's selected winner at the moment the fold
 * completes, before the next fold starts, so the panel can
 * apply that fold's configuration while the run continues
 * (Simon's live-apply rule, 2026-12-31).
 */
export interface WfoRunHooks {
  readonly onTrialStart?: (foldIndex: number, candidate: WfoCandidate) => void
  readonly onCandidateScored?: (foldIndex: number, entry: WfoScoredCandidate) => void
  readonly onFoldWinner?: (
    foldIndex: number,
    inputs: Readonly<Record<string, PineInputValue>>,
  ) => void
}
