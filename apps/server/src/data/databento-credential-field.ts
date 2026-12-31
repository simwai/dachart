// One credential field a bring-your-own-key plugin asks for in the
// settings surface. Field-for-field the DataSourceCredentialField of
// the datasource-plugin branch (data-source-plugin.ts there); it is
// restated here because that branch has not landed on this one's base
// yet, and it is deleted in favour of the shared type when it does.
export interface DatabentoCredentialField {
  readonly key: string
  readonly label: string
  readonly kind: 'secret' | 'select'
  readonly options: readonly { readonly id: string; readonly label: string }[]
}
