import { type AuthorProfileView } from './author-profile-view.interface.js'
import { type PublicationSummaryView } from './publication-summary-view.interface.js'

/** Community search: public scripts matched on title, description
 * and author, plus author profiles matched on name. */
export interface CommunitySearchResponse {
  readonly publications: readonly PublicationSummaryView[]
  readonly authors: readonly AuthorProfileView[]
}
