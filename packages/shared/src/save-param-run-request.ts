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
  // Community Best (optional, additive): the market key in the
  // server vocabulary (candle.source / candle.symbol_id), the data
  // window the score was computed over, and the display metrics.
  // Clients that predate the feature send none of these and simply
  // never challenge; a client that sends some but not all of the key
  // and window fields is treated the same way. `exchange` is only
  // format-checked here (a string); which source ids the server
  // actually serves is a runtime registry question, checked as a
  // plausibility gate in the CommunityBestService.
  exchange: z.string().min(1).max(32).optional(),
  symbolId: z.string().min(1).max(64).optional(),
  windowFirstBarMs: z.number().int().nonnegative().optional(),
  windowLastBarMs: z.number().int().nonnegative().optional(),
  barCount: z.number().int().nonnegative().optional(),
  netProfitPct: z.number().finite().nullable().optional(),
  maxDrawdownPct: z.number().finite().nullable().optional(),
  /** Walk-forward runs only: the stitched out-of-sample score. The
   * stored fold score is in-sample and never counts for a title. */
  oosScore: z.number().finite().nullable().optional(),
  /** The reigning champion re-evaluated on this run's exact window,
   * when a champion existed and the client could re-evaluate it. */
  championRescore: z.number().finite().nullable().optional(),
})

export type SaveParamRunRequest = z.infer<typeof saveParamRunRequestSchema>
