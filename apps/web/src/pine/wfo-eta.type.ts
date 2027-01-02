/**
 * What the running view may honestly say about the time left in
 * a run (Simon, 2027-01-02): an estimate derived from the
 * MEASURED rate of finished evaluations, or — when the projected
 * remainder runs past any plausible sitting — the rate itself
 * and the evaluations left. The probe-based projection the panel
 * used before (one trial's duration times the whole space)
 * produced fantasy readings like "about 407:45 left" two minutes
 * into a 15,191-evaluation run; it is not a shape this union has.
 */
export type WfoEta =
  /** Too few finished evaluations to project from yet. */
  | { readonly kind: 'sampling' }
  /** A projected remainder inside the plausible bound. */
  | { readonly kind: 'duration'; readonly remainingMs: number }
  /** Past the plausible bound: show the measured rate instead. */
  | {
      readonly kind: 'rate'
      readonly perMinute: number
      readonly remaining: number
    }
  /** Nothing left to project. */
  | { readonly kind: 'done' }
