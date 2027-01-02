import {
  auditSpace,
  WFO_HARD_EVALUATION_LIMIT,
  WFO_SOFT_EVALUATION_LIMIT,
  type WfoConfig,
} from './wfo.js'

import { type WfoSpaceAudit } from './wfo-space-audit.interface.js'

import { resolveWfoAxes } from './wfo-axes-helpers.js'

/**
 * The audit for a sampled search. auditSpace prices a run at the
 * full combination count, which is the grid's cost; a sampler's
 * cost is its budget, so the limit check runs on the evaluations
 * that will actually happen (budget per fold, plus each fold's
 * out-of-sample run and the probe/static pair). The structural
 * findings (empty lists, per-dimension caps, no dimensions) carry
 * over unchanged — a sampler does not excuse a broken space.
 */
export function auditSearchSpace(config: WfoConfig, foldCount: number): WfoSpaceAudit {
  const base = auditSpace(config.dimensions, foldCount)
  const { budget } = resolveWfoAxes(config)
  const totalEvaluations = budget * foldCount + foldCount + 2
  const errors = base.errors.filter((error) => !error.startsWith('over-hard-limit'))
  if (totalEvaluations > WFO_HARD_EVALUATION_LIMIT) {
    errors.push(`over-hard-limit:${totalEvaluations}`)
  }
  const warnings = base.warnings.filter((warning) => !warning.startsWith('over-soft-limit'))
  if (totalEvaluations > WFO_SOFT_EVALUATION_LIMIT && errors.length === 0) {
    warnings.push(`over-soft-limit:${totalEvaluations}`)
  }
  return { combinations: base.combinations, totalEvaluations, errors, warnings }
}
