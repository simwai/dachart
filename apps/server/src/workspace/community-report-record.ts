export interface CommunityReportRecord {
  readonly id: number
  readonly publicationId: number
  readonly publicationTitle: string
  readonly reporterId: number
  readonly reporterName: string
  readonly reason: string
  readonly createdAt: string
}
