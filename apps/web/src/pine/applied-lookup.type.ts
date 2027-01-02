import { type AppliedStudy } from '../stores/applied-study.interface.js'

/**
 * What one pane's studies have produced, keyed by study instance id:
 * the pine store's applied runs while the owner is looking at the
 * chart. A study without a run publishes as a name with empty outputs.
 */
export type AppliedLookup = (paneIndex: number, instanceId: string) => AppliedStudy | undefined
