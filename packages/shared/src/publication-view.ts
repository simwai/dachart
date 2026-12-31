import { type PublicationSummaryView } from './publication-summary-view.js'
import { type PublicationVersionView } from './publication-version-view.js'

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
}
