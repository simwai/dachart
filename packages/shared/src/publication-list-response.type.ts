import { type ListResponse } from './list-response.interface.js'
import { type PublicationSummaryView } from './publication-summary-view.interface.js'

export type PublicationListResponse = ListResponse<PublicationSummaryView>
