import { type WfoValidation } from '@dachart/shared/wfo.js'

/**
 * The panel header's title key for a job's mode (Simon,
 * 2027-01-02): the single-window Bayesian run is the QUICK
 * optimisation and must never be titled walk-forward; only a
 * real walk-forward job carries the walk-forward title; with no
 * job in view the header stays neutral.
 */
export function wfoTitleKey(validation: WfoValidation | undefined): string {
  return validation === 'single-window'
    ? 'tester.wfo.presetQuick'
    : validation === 'walk-forward'
      ? 'tester.wfo.title'
      : 'tester.wfo.titleNeutral'
}

/** A job row's mode label: the same distinction, in row form. */
export function wfoModeLabelKey(validation: WfoValidation): string {
  return validation === 'single-window' ? 'tester.wfo.presetQuick' : 'tester.wfo.title'
}
