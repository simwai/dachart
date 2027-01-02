import { type AuthorProfileRecord } from './author-profile-record.interface.js'
import { type PublicationSummaryRecord } from './publication-summary-record.interface.js'

export interface AuthorPage {
  readonly profile: AuthorProfileRecord
  readonly scripts: readonly PublicationSummaryRecord[]
}
