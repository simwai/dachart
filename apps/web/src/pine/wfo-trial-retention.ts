import { type PineInputValue } from '@dachart/shared/pine.js'
import { type WfoPersistedTrial } from '@dachart/shared/wfo-persisted-trial.interface.js'
import { type WfoScoredCandidate } from '@dachart/shared/wfo-scored-candidate.interface.js'

// A results store caps at a handful of records, so an unbounded
// trial list would crowd out the records themselves; above the cap
// only the trials a reader can act on (the best by score) survive.
export const WFO_TRIAL_PERSISTENCE_LIMIT = 2500
export const WFO_TRIAL_TRUNCATED_KEEP = 100

export interface PersistedTrials {
  readonly trials: readonly WfoPersistedTrial[]
  readonly truncated: boolean
}

function byScoreDescending(a: WfoPersistedTrial, b: WfoPersistedTrial): number {
  return (b.score ?? Number.NEGATIVE_INFINITY) - (a.score ?? Number.NEGATIVE_INFINITY)
}

// The lean conversion without the persistence cap: the in-session
// views always see the full set; only the stored record is capped.
export function toPersistedTrialList(
  scored: readonly WfoScoredCandidate[],
): readonly WfoPersistedTrial[] {
  const trials: WfoPersistedTrial[] = []
  for (const entry of scored) {
    trials.push({
      varied: entry.candidate.varied,
      tuple: entry.candidate.tuple,
      score: entry.score ?? null,
      metrics: entry.metrics ?? null,
    })
  }
  return trials
}

export function toPersistedTrials(scored: readonly WfoScoredCandidate[]): PersistedTrials {
  const trials = [...toPersistedTrialList(scored)]
  if (trials.length <= WFO_TRIAL_PERSISTENCE_LIMIT) {
    return { trials, truncated: false }
  }
  return {
    trials: [...trials].sort(byScoreDescending).slice(0, WFO_TRIAL_TRUNCATED_KEEP),
    truncated: true,
  }
}

// The exact inverse of how enumerateCandidates built a candidate:
// base inputs first, the trial's varied values on top.
export function reconstructTrialInputs(
  baseInputs: Readonly<Record<string, PineInputValue>>,
  trial: WfoPersistedTrial,
): Readonly<Record<string, PineInputValue>> {
  return { ...baseInputs, ...trial.varied }
}
