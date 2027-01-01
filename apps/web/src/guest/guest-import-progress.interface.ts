export interface GuestImportProgress {
  readonly scriptIds: Readonly<Record<string, string>>
  readonly layoutIds: Readonly<Record<string, string>>
  readonly drawingsLayoutIds: readonly string[]
  readonly watchlistImported: boolean
}
