/** Why a job write was refused: another job is already active
 * for the same script instance, or the write itself failed (a
 * record structured storage cannot clone, a full quota) — the
 * caller decides what each refusal means for the run. */
export type WfoJobConflict =
  | { readonly kind: 'instance-busy'; readonly activeJobId: string }
  | { readonly kind: 'storage-failed' }
