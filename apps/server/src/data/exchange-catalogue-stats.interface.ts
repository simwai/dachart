export interface ExchangeCatalogueStats {
  readonly knownExchanges: number
  readonly loadedCatalogues: number
  readonly failedCatalogues: number
  readonly pendingCatalogues: number
  readonly catalogueHits: number
  readonly onDemandAdapters: number
}
