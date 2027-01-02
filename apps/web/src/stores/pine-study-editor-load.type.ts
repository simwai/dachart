export type PineStudyEditorLoad =
  | { readonly kind: 'script'; readonly id: string }
  | { readonly kind: 'draft'; readonly name: string; readonly source: string }
