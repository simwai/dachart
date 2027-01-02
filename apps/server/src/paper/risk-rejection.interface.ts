/** A refused intent: the rule that refused it and the reason, in the
 * shape the instance log and the cockpit show. A rejection is an
 * event with a reason, never a silent drop. */
export interface RiskRejection {
  readonly rule: string
  readonly reason: string
}
