// The connection test answers one question -- does the stored
// credential authenticate against the source -- in the user's words,
// never with the upstream payload attached.
export interface DataSourceTestResultView {
  readonly ok: boolean
  readonly message: string
}
