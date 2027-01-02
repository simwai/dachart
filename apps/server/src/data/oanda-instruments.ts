// The curated OANDA instrument list the plugin will search over:
// the majors, the common USD crosses and the two spot metals. The
// full v20 catalogue runs to thousands of CFD instruments; a curated
// list keeps search results signal-dense, and it can grow without
// touching the adapter. Ids are the house symbol form ("XAU/USD") --
// the v20 form ("XAU_USD") is an upstream spelling that stays inside
// the plugin, translated at its boundary.
export const OANDA_INSTRUMENTS: readonly string[] = [
  'EUR_USD',
  'USD_JPY',
  'GBP_USD',
  'USD_CHF',
  'AUD_USD',
  'USD_CAD',
  'NZD_USD',
  'EUR_GBP',
  'EUR_JPY',
  'GBP_JPY',
  'EUR_CHF',
  'EUR_CAD',
  'EUR_AUD',
  'EUR_NZD',
  'AUD_JPY',
  'AUD_CAD',
  'AUD_NZD',
  'GBP_CHF',
  'GBP_AUD',
  'CAD_JPY',
  'CHF_JPY',
  'NZD_JPY',
  'USD_ZAR',
  'USD_MXN',
  'USD_TRY',
  'XAU_USD',
  'XAG_USD',
]

export function oandaSymbolId(instrument: string): string {
  return instrument.replace('_', '/')
}

export function oandaInstrument(symbolId: string): string {
  return symbolId.replace('/', '_')
}

export function oandaLabel(symbolId: string): string {
  return `${symbolId.replace('/', ' / ')} · OANDA`
}
