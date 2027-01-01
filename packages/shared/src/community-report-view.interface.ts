/** One report in the admin moderation queue: who reported which
 * publication, and why. Admins only — the queue is never public. */
export interface CommunityReportView {
  readonly id: string
  readonly publicationId: string
  readonly publicationTitle: string
  readonly reporterId: string
  readonly reporterName: string
  readonly reason: string
  readonly createdAt: string
}
