export interface CcxtAdapterConfig {
  // Any CCXT exchange id; the registry enumerates them from the
  // library, so this is deliberately not a closed union.
  readonly exchangeId: string
  readonly httpsProxy: string | undefined
  // A spot-only public-data host (Binance's, when the main host refuses
  // the location) serves no perpetual markets; configuring one therefore
  // also confines the loaded market list to spot.
  readonly spotApiUrl: string | undefined
}
