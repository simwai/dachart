import { type PublicationSummaryView } from './publication-summary-view.interface.js'
import { type PublicationVersionView } from './publication-version-view.interface.js'

/**
 * The script page's full view: the summary plus the two things only
 * the page carries — the source itself (v1 publications are
 * open-source, so the source is public by definition) and the update
 * history with its release notes.
 */
export interface PublicationView extends PublicationSummaryView {
  readonly source: string
  readonly versions: readonly PublicationVersionView[]
  /** Epoch seconds until which the author may still edit title,
   * description and source directly (publish time + 15 minutes);
   * after it, changes travel as updates with release notes. */
  readonly editableUntil: string
  /** Whether the caller is the author (edit/update/delete/report
   * controls key off this, never off a name comparison). */
  readonly mine: boolean
  /** Public page views of this publication's script page. */
  readonly views: number
  /** The author's saved-script id, present only when the caller is
   * the author: their editor hand-off selects the saved script,
   * where a reader's fork starts from the published source. */
  readonly scriptId?: string | undefined
}
