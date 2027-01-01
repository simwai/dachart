/** One update a publication received after its edit window closed:
 * the release note the author shipped with the new source. */
export interface PublicationVersionView {
  readonly id: string
  readonly note: string
  readonly createdAt: string
}
