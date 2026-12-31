import { type AuthorProfileRecord } from './author-profile-record.js'
import { type PublicationSummaryRecord } from './publication-summary-record.js'

export interface CommunitySearchResult {
  readonly publications: readonly PublicationSummaryRecord[]
  readonly authors: readonly AuthorProfileRecord[]
}
