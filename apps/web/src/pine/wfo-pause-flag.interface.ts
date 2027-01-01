/**
 * The pause request flag, the cancel flag's sibling: the panel
 * sets `requested`, the runner honours it at the next evaluation
 * boundary — the evaluation in flight finishes and is
 * checkpointed, then the run returns its checkpoint as a paused
 * outcome instead of a record. Nothing is frozen mid-evaluation;
 * a paused job is a checkpointed job, and resuming it is the
 * reload-resume path with a different label.
 */
export interface WfoPauseFlag {
  requested: boolean
}
