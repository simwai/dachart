import { type WfoEta } from './wfo-eta.type.js'

/** Evaluations to wait for before a measured rate means anything. */
const MIN_SAMPLES = 10

/** A projected remainder past twelve hours is not a duration a
 * user can act on; past it the honest display is the rate. */
const MAX_PLAUSIBLE_REMAINING_MS = 12 * 60 * 60 * 1000

/**
 * The remaining-time estimate for a run, from the measured rate
 * (elapsed over finished evaluations) and the evaluations left —
 * never from a single probe trial extrapolated over the space.
 */
export function wfoEta(elapsedMs: number, completed: number, total: number): WfoEta {
  if (total <= 0 || completed >= total) {
    return { kind: 'done' }
  }
  if (completed < MIN_SAMPLES || elapsedMs <= 0) {
    return { kind: 'sampling' }
  }
  const remaining = total - completed
  const remainingMs = (elapsedMs / completed) * remaining
  if (remainingMs > MAX_PLAUSIBLE_REMAINING_MS) {
    return { kind: 'rate', perMinute: (completed / elapsedMs) * 60_000, remaining }
  }
  return { kind: 'duration', remainingMs }
}

/** m:ss past a minute, bare seconds below it — the panel's
 * duration shape, shared by the jobs column's live detail. */
export function formatWfoDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  return minutes > 0 ? `${minutes}:${String(seconds % 60).padStart(2, '0')}` : `${seconds}s`
}
