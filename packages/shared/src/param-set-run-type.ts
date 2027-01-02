import { z } from 'zod'

/**
 * Which kind of run produced a parameter set: a single-window
 * parameter optimisation, or a walk-forward run (whose stored set
 * is its final fold's winner, by the same rule the live-apply
 * stream follows).
 */
export type ParamSetRunType = 'optimisation' | 'walk-forward'

export const paramSetRunTypeSchema = z.enum(['optimisation', 'walk-forward'])
