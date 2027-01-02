import { type PineInputValue } from './pine-input-value.type.js'

/**
 * A parameter set's payload: the FULL input record of a script
 * instance (the run's un-varied base inputs merged with the
 * winner's varied values), never only the varied subset — applying
 * a set must restore the whole stand, including values a later
 * script version may have re-declared.
 */
export type ParamSetInputs = Readonly<Record<string, PineInputValue>>
