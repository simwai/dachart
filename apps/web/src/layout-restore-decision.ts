import { type PaneState } from '@dachart/shared/layout.js'

/**
 * Whether a change of the active layout id means the studies on
 * screen must be restored from the layout store.
 *
 * The layout store separates the two ways the active id moves:
 * a real switch (activate, load-example, start-new, seed) always
 * replaces the panes array with the incoming layout's own, while
 * the first save of a fresh layout only assigns the id the layout
 * gains by being saved — the panes stay the very same array,
 * because the layout on screen did not change, it just got its
 * name in the workspace. Restoring on that second transition
 * cleared every applied study and re-ran it for nothing, which
 * visibly unmounted the bottom panel mid-run; the studies already
 * on screen ARE this layout's studies.
 */
export function shouldRestoreStudies(
  id: string | undefined,
  previousId: string | undefined,
  panes: readonly PaneState[],
  previousPanes: readonly PaneState[],
): boolean {
  if (id === previousId) {
    return false
  }
  return panes !== previousPanes
}
