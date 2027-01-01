import { z } from 'zod'

import { paramSetInputsSchema } from './param-set-inputs.js'

/**
 * A candidate from a run's top sets, kept under a user-chosen
 * name. The origin fields describe the run the candidate came
 * from; they stay on the set as its label even though the set
 * itself was saved later and by hand.
 */
export const saveNamedParamSetRequestSchema = z.object({
  scriptKey: z.string().min(1).max(128),
  scriptTitle: z.string().min(1).max(200),
  name: z.string().min(1).max(60),
  symbol: z.string().min(1).max(64),
  timeframe: z.string().min(1).max(16),
  scoreKind: z.enum(['stern', 'calmar']),
  score: z.number().finite().nullable(),
  closedTrades: z.number().int().nonnegative().nullable(),
  inputs: paramSetInputsSchema,
  runAtMs: z.number().int().positive(),
})

export type SaveNamedParamSetRequest = z.infer<typeof saveNamedParamSetRequestSchema>
