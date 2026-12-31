import { type AuthorProfileRecord } from './author-profile-record.js'
import { type PublicationSummaryRecord } from './publication-summary-record.js'

export interface AuthorPage {
  readonly profile: AuthorProfileRecord
  readonly scripts: readonly PublicationSummaryRecord[]
}
