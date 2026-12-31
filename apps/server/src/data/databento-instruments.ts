// The instruments the Databento source serves in v1: the CME Globex
// products the first user request named (ES, NQ, GC) plus their micro
// contracts, all unambiguous roots in the GLBX.MDP3 dataset (which
// covers CME, CBOT, NYMEX and COMEX). The catalogue is curated and
// static on purpose: Databento has no free symbol-list call worth
// paging for six roots, and a root the adapter cannot map must fail
// loudly in fetch, never silently return another product's bars.
export interface DatabentoInstrument {
  // The id DaChart routes by (with source 'databento'): the CME root.
  readonly symbolId: string
  readonly name: string
}

export const DATABENTO_DATASET = 'GLBX.MDP3'

export const DATABENTO_INSTRUMENTS: readonly DatabentoInstrument[] = [
  { symbolId: 'ES', name: 'E-mini S&P 500' },
  { symbolId: 'MES', name: 'Micro E-mini S&P 500' },
  { symbolId: 'NQ', name: 'E-mini Nasdaq-100' },
  { symbolId: 'MNQ', name: 'Micro E-mini Nasdaq-100' },
  { symbolId: 'GC', name: 'Gold' },
  { symbolId: 'MGC', name: 'Micro Gold' },
]

export function databentoInstrument(symbolId: string): DatabentoInstrument | undefined {
  return DATABENTO_INSTRUMENTS.find((instrument) => instrument.symbolId === symbolId)
}

// The continuous front-month symbol for a root, in Databento's
// continuous symbology (requested with stype_in 'continuous'). The
// roll rule is the calendar rule ('.c.'): the alternatives rank by
// volume ('.v.') or open interest ('.n.'), which are only knowable
// after the fact, so a series built on them rewrites its own past at
// every roll. The calendar front month is deterministic -- the same
// contract a chart showed yesterday is the one it shows tomorrow.
export function databentoContinuousSymbol(symbolId: string): string | undefined {
  const instrument = databentoInstrument(symbolId)
  return instrument === undefined ? undefined : `${instrument.symbolId}.c.0`
}
