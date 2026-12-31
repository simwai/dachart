export interface PublicationCommentRecord {
  readonly id: number
  readonly publicationId: number
  readonly authorId: number
  readonly authorName: string
  readonly body: string
  readonly createdAt: string
}
