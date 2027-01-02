import { type PineSymbolInfo } from './pine-symbol-info.interface.js'

// The fiat codes the forex rule recognises: a six-letter symbol made
// of two of these is a forex pair (EURUSD, USDJPY), never a stock.
const FIAT_CODES: readonly string[] = ['USD', 'EUR', 'JPY', 'GBP', 'CHF', 'AUD', 'NZD', 'CAD']

// Quote suffixes that mark a crypto pair outright: no listed stock
// or forex pair ends in a stablecoin code.
const STABLE_QUOTES: readonly string[] = ['USDT', 'USDC', 'BUSD', 'FDUSD', 'DAI']

/**
 * The fiat a stable quote is a token of, or undefined for any other
 * code. Hosts keep their currency-rate books in fiat (a USD→EUR
 * rate), while a stable-quoted chart's accounting currency is the
 * token itself (USDT) — the two name the same unit of account, so
 * the runner bridges them when it registers the host's rates. A
 * rate supplied under the token's own code always wins over the
 * bridge; the bridge only fills a pair nobody supplied.
 */
export function dollarStableAnchor(code: string): string | undefined {
  return STABLE_QUOTES.includes(code.toUpperCase()) ? 'USD' : undefined
}

/**
 * The most decimal places any of the given prices needs. A market's
 * tick cannot be finer than the finest step its own tape prints, so
 * this bounds the tick from the data the run already has.
 */
function finestDecimalStep(prices: readonly number[]): number | undefined {
  let decimals = 0
  for (const price of prices) {
    if (!Number.isFinite(price) || price <= 0) {
      continue
    }
    const text = String(price)
    const dot = text.indexOf('.')
    if (dot >= 0 && !text.includes('e')) {
      decimals = Math.max(decimals, text.length - dot - 1)
    }
  }
  if (decimals === 0) {
    return undefined
  }
  return 10 ** -Math.min(decimals, 8)
}

/**
 * Derive the `syminfo` facts a run needs from the chart symbol alone
 * (plus, for a crypto pair's tick, the run's own prices). This is a
 * documented heuristic, not market data: it exists because the
 * engine's defaults are wrong by class — `syminfo.basecurrency` comes
 * back empty, so a script that builds tickers from it (HALDRO's
 * aggregation) can never work, and `syminfo.mintick` defaults to
 * 0.01, wrong for JPY pairs and for the crypto pairs whose tape
 * prints finer steps. A host that knows the real facts
 * passes `PineRunRequest.symbolInfo`, which wins over every rule
 * here field by field.
 */
export function derivePineSymbolInfo(
  symbol: string,
  prices: readonly number[] = [],
): PineSymbolInfo {
  // Exchange prefixes ('BINANCE:BTCUSDT') and the perp suffix
  // ('BTCUSDT.P') are venue spelling, not part of the pair.
  const bare = (symbol.split(':').pop() ?? symbol).replace(/\.P$/, '')
  const tick = finestDecimalStep(prices)
  // The tape may only REFINE the engine's 0.01 default, never coarsen
  // it: a feed can print coarser than the real tick (the BTCUSDT
  // corpus tape is rounded to one decimal, which would otherwise
  // declare a 0.1 tick and shift every simulated fill), but it can
  // never print finer than the tick — so a finer tape step is proof,
  // a coarser one is not.
  const tickField = tick !== undefined && tick < 0.01 ? { mintick: tick } : {}
  // The CCXT spelling carries the split in the symbol itself.
  if (bare.includes('/')) {
    const [base = '', quote = ''] = bare.split('/')
    return {
      type: 'crypto',
      basecurrency: base.toUpperCase(),
      currency: quote.toUpperCase(),
      pointvalue: 1,
      ...tickField,
    }
  }
  const upper = bare.toUpperCase()
  if (upper.length === 6) {
    const base = upper.slice(0, 3)
    const quote = upper.slice(3)
    if (FIAT_CODES.includes(base) && FIAT_CODES.includes(quote)) {
      return {
        type: 'forex',
        basecurrency: base,
        currency: quote,
        pointvalue: 1,
        mintick: base === 'JPY' || quote === 'JPY' ? 0.001 : 0.00001,
      }
    }
  }
  for (const quote of STABLE_QUOTES) {
    if (upper.endsWith(quote) && upper.length > quote.length) {
      return {
        type: 'crypto',
        basecurrency: upper.slice(0, upper.length - quote.length),
        currency: quote,
        pointvalue: 1,
        ...tickField,
      }
    }
  }
  // Anything else keeps the engine's stock defaults; only the type
  // is stated, so a script branching on it sees the same value the
  // engine would have assumed.
  return { type: 'stock' }
}

/**
 * The facts a run declares: the derivation, overridden field by
 * field by the host's explicit facts, with no undefined values —
 * an absent field must fall through to the engine's handling, not
 * overwrite a derived fact with nothing.
 */
export function mergedPineSymbolInfo(
  symbol: string,
  prices: readonly number[],
  declared: PineSymbolInfo | undefined,
): PineSymbolInfo {
  const merged: Record<string, unknown> = {}
  for (const [key, value] of Object.entries({
    ...derivePineSymbolInfo(symbol, prices),
    ...declared,
  })) {
    if (value !== undefined) {
      merged[key] = value
    }
  }
  return merged as PineSymbolInfo
}
