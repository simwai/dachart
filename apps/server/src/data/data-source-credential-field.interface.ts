// One credential field a datasource plugin declares: a secret is
// collected once and stored encrypted, a select is a fixed choice
// (the environment a token belongs to, for example) validated against
// its declared options on save.
export interface DataSourceCredentialField {
  readonly key: string
  readonly label: string
  readonly kind: 'secret' | 'select'
  readonly options: ReadonlyArray<{ readonly id: string; readonly label: string }>
}
