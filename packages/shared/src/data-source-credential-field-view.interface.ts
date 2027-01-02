// One credential field a datasource asks for, as the settings form
// renders it: a secret is a write-only password input, a select is a
// fixed choice (the environment a token belongs to, for example).
export interface DataSourceCredentialFieldView {
  readonly key: string
  readonly label: string
  readonly kind: 'secret' | 'select'
  readonly options: ReadonlyArray<{ readonly id: string; readonly label: string }>
}
