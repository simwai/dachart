export interface LibraryRoute {
  readonly kind: 'feed' | 'script' | 'author' | 'rules'
  readonly id?: string
}
