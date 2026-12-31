import { z } from 'zod'

// A source id names a feed: the two native adapters ("bybit", "yahoo")
// or any CCXT exchange id. Which ids the server actually serves is
// decided by its runtime exchange registry, enumerated from CCXT
// itself, so this schema pins only the id's shape — a closed enum
// would freeze the catalogue at whatever happened to be wired up when
// the schema was written, and every stored layout naming a newer
// exchange would fail validation.
export const candleSourceSchema = z.string().regex(/^[a-z][a-z0-9]{0,31}$/)

export type CandleSource = z.infer<typeof candleSourceSchema>

export const candleSchema = z.object({
  timeMs: z.number(),
  open: z.number(),
  high: z.number(),
  low: z.number(),
  close: z.number(),
  volume: z.number(),
  symbolId: z.string(),
  timeframe: z.string(),
  source: candleSourceSchema,
})

// CCXT-shaped sources name symbols in unified form ("BTC/USDT" spot,
// "BTC/USDT:USDT" perpetual), so the pattern admits the separators
// that form needs alongside the plain ticker shapes. Yahoo adds two
// more shapes: its continuous futures carry an equals sign ("ES=F")
// and dashed tickers exist ("BRK-B"), so "=" and "-" are admitted too.
export const SYMBOL_ID_PATTERN = /^[A-Z0-9./:=-]{1,32}$/

export const symbolRefSchema = z.object({
  symbolId: z.string().regex(SYMBOL_ID_PATTERN),
  source: candleSourceSchema,
})

export type SymbolRef = z.infer<typeof symbolRefSchema>
