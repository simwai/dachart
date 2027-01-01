import { z } from 'zod'

import { paramSetInputsSchema } from './param-set-inputs.js'
import { paramSetRunTypeSchema } from './param-set-run-type.js'

/**
 * The winner of a completed run, uploaded by the client that
 * computed it. `runKey` identifies the run (the run record's
 * config hash and completion time): uploading the same run twice
 * — a panel remount, a second device restoring the same local
 * result — stores it once. Only winners are ever sent; the
 * endpoint is the history's only way in, so winner-only is a
 * property of the contract, not of the client's discipline.
 */
export const saveParamRunRequestSchema = z.object({
  runKey: z.string().min(1).max(200),
  scriptKey: z.string().min(1).max(128),
  scriptTitle: z.string().min(1).max(200),
  runType: paramSetRunTypeSchema,
  symbol: z.string().min(1).max(64),
  timeframe: z.string().min(1).max(16),
  scoreKind: z.enum(['stern', 'calmar']),
  score: z.number().finite().nullable(),
  closedTrades: z.number().int().nonnegative().nullable(),
  inputs: paramSetInputsSchema,
  runAtMs: z.number().int().positive(),
})

export type SaveParamRunRequest = z.infer<typeof saveParamRunRequestSchema>
