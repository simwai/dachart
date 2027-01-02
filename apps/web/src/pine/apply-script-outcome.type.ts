export type ApplyScriptOutcome =
  | { readonly kind: 'applied'; readonly instanceId: string }
  | { readonly kind: 'cap-refused' }
  | { readonly kind: 'failed'; readonly message?: string | undefined }
