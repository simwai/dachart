// Only the token's hash is stored, so a link's URL can be shown
// exactly once, at creation — the same discipline as API tokens. In
// lists the url is null and the row reports creation and revocation
// state instead.
export interface ShareLinkView {
  readonly id: string
  readonly url: string | null
  readonly createdAt: string
  readonly revokedAt: string | null
}
