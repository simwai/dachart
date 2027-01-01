/** One flat comment under a publication. v1 comments do not thread:
 * the list is the whole discussion, newest first. */
export interface PublicationCommentView {
  readonly id: string
  readonly publicationId: string
  readonly authorId: string
  readonly authorName: string
  readonly body: string
  readonly createdAt: string
}
