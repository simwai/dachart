import { type AuthorProfileRecord } from './author-profile-record.interface.js'
import { type PublicationSummaryRecord } from './publication-summary-record.interface.js'

export interface CommunitySearchResult {
  readonly publications: readonly PublicationSummaryRecord[]
  readonly authors: readonly AuthorProfileRecord[]
}
