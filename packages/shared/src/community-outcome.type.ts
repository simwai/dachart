/**
 * What a completed run's Community Best challenge did, reported
 * back on the run-upload response so the client can tell the runner
 * honestly what happened:
 * - 'champion': the run now holds the title for its key (first
 *   champion or a won title fight).
 * - 'challenged': the run fought and lost; the reigning champion
 *   survived one more challenge.
 * - 'gated': the run was not admitted to a title fight (a quality
 *   gate failed, or no comparable score exists).
 * - 'none': no challenge was attempted at all (the upload carried
 *   no Community Best fields, the run was a re-upload, the account
 *   opted out, or the script is not published).
 */
export type CommunityOutcome = 'champion' | 'challenged' | 'gated' | 'none'
