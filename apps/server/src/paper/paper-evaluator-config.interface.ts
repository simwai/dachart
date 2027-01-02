import { type PaperInstanceEntity } from './paper-instance-entity.js'
import { type PaperRiskRules } from './risk-rules.interface.js'

export interface PaperEvaluatorConfig {
  /** Fallback heartbeat and delay cap. The schedule itself follows
   * bar closes (see the class comment); this bounds how long an
   * instance with no group-mates can wait for a retry. */
  readonly tickMs: number
  readonly warmupBars: number
  readonly maxRunMs: number
  /** The book definition's risk rules for an instance, when the book
   * states its own (decision B1: server-side, per book). Absent, the
   * instance runs under `defaultPaperRiskRules` — the tester-faithful
   * profile. */
  readonly riskRulesFor?: (instance: PaperInstanceEntity) => PaperRiskRules
}
