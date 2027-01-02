import {
  candleSourceSchema,
  symbolRefSchema,
  type CandleSource,
  type SymbolRef,
} from './candle-schemas.js'

import { type Candle } from './candle.interface.js'

import { type SanityReport } from './sanity-report.interface.js'

import { type TimeframeMenuEntry } from './timeframe-menu-entry.interface.js'

// Yahoo is the only non-crypto source: every other source serves the
// crypto timeframes and routes through the crypto candle endpoint.
export const CRYPTO_SOURCES: readonly CandleSource[] = [
  'bybit',
  'binance',
  'bitget',
  'gate',
  'bitfinex',
  'kraken',
  'krakenfutures',
  'okx',
]

// Funding figures may only be shown for sources whose settled
// funding history the server actually supplies; a source missing
// here keeps the tester funding hidden instead of displaying
// another exchange's rates. Bitfinex is absent on purpose: it
// serves no settled funding series anywhere (its derivatives
// status history is a snapshot stream, not settlement events), so
// its funding stays unavailable rather than approximated.
export const FUNDING_SOURCES: readonly CandleSource[] = [
  'bybit',
  'binance',
  'bitget',
  'gate',
  'krakenfutures',
  'okx',
]

// Display names for the sources a user is most likely to meet. The
// long tail of CCXT exchanges is not listed: their hits carry the
// exchange's own name from CCXT (SymbolHit.sourceName), and anything
// else falls back to the bare id rather than a wrong name.
const SOURCE_DISPLAY_NAMES: Readonly<Partial<Record<CandleSource, string>>> = {
  bybit: 'Bybit',
  yahoo: 'Yahoo',
  oanda: 'OANDA',
  binance: 'Binance',
  bitget: 'Bitget',
  gate: 'Gate.io',
  bitfinex: 'Bitfinex',
  kraken: 'Kraken',
  krakenfutures: 'Kraken Futures',
  okx: 'OKX',
  kucoin: 'KuCoin',
  kucoinfutures: 'KuCoin Futures',
  coinbase: 'Coinbase',
  bitstamp: 'Bitstamp',
  mexc: 'MEXC',
  htx: 'HTX',
  deribit: 'Deribit',
  bingx: 'BingX',
  cryptocom: 'Crypto.com',
  upbit: 'Upbit',
  gemini: 'Gemini',
  phemex: 'Phemex',
  lbank: 'LBank',
  whitebit: 'WhiteBIT',
  xt: 'XT.COM',
  bitrue: 'Bitrue',
  bitvavo: 'Bitvavo',
  coinone: 'Coinone',
  bithumb: 'Bithumb',
  hitbtc: 'HitBTC',
  poloniex: 'Poloniex',
  woo: 'WOO X',
  hyperliquid: 'Hyperliquid',
  delta: 'Delta Exchange',
  bitflyer: 'bitFlyer',
  coincheck: 'Coincheck',
  zaif: 'Zaif',
  bitbank: 'bitbank',
  btcturk: 'BTCTurk',
  bitso: 'Bitso',
  luno: 'Luno',
  mercado: 'Mercado Bitcoin',
  cex: 'CEX.IO',
  bitbns: 'Bitbns',
  databento: 'Databento',
}

export function sourceDisplayName(source: CandleSource): string {
  return SOURCE_DISPLAY_NAMES[source] ?? source
}

export function parseCandleSource(value: unknown): CandleSource | undefined {
  const parsed = candleSourceSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

export function checkSanity(candles: readonly Candle[], nowMs: number): SanityReport {
  const problems: string[] = []
  if (candles.length === 0) {
    return {
      count: 0,
      firstTimeMs: 0,
      lastTimeMs: 0,
      lastClose: 0,
      newestAgeMinutes: Number.POSITIVE_INFINITY,
      allSane: false,
      problems: ['empty series'],
    }
  }
  let prevTime = -1
  for (const candle of candles) {
    if (!(
      candle.high >= candle.low &&
      candle.high >= candle.open &&
      candle.high >= candle.close &&
      candle.low <= candle.open &&
      candle.low <= candle.close
    )) {
      problems.push(`OHLC inconsistent at ${new Date(candle.timeMs).toISOString()}`)
    }
    if (!(candle.open > 0 && candle.high > 0 && candle.low > 0 && candle.close > 0)) {
      problems.push(`non-positive price at ${new Date(candle.timeMs).toISOString()}`)
    }
    if (!(candle.volume >= 0)) {
      problems.push(`negative volume at ${new Date(candle.timeMs).toISOString()}`)
    }
    if (candle.timeMs <= prevTime) {
      problems.push(
        `timestamps not strictly increasing at ${new Date(candle.timeMs).toISOString()}`,
      )
    }
    prevTime = candle.timeMs
  }
  const first = candles[0]
  const last = candles[candles.length - 1]
  if (!first || !last) {
    return {
      count: candles.length,
      firstTimeMs: 0,
      lastTimeMs: 0,
      lastClose: 0,
      newestAgeMinutes: Number.POSITIVE_INFINITY,
      allSane: false,
      problems: ['series vanished during check'],
    }
  }
  return {
    count: candles.length,
    firstTimeMs: first.timeMs,
    lastTimeMs: last.timeMs,
    lastClose: last.close,
    newestAgeMinutes: (nowMs - last.timeMs) / 60_000,
    allSane: problems.length === 0,
    problems,
  }
}

export function timeframeMs(timeframe: string): number | undefined {
  switch (timeframe) {
    case '1m':
      return 60_000
    case '3m':
      return 180_000
    case '5m':
      return 300_000
    case '15m':
      return 900_000
    case '30m':
      return 1_800_000
    case '1h':
      return 3_600_000
    case '2h':
      return 7_200_000
    case '3h':
      return 10_800_000
    case '4h':
      return 14_400_000
    case '6h':
      return 21_600_000
    case '12h':
      return 43_200_000
    case '1d':
      return 86_400_000
    case '1w':
      return 604_800_000
    case '1M':
      // A calendar month has no fixed length; 30 days is the nominal
      // step the paging anchors and the closed-bar check use. Both
      // err on the late side (a month bar counts as closed only once
      // a full nominal month has passed its open), so a forming
      // month bar is never treated as closed early.
      return 2_592_000_000
    default:
      return undefined
  }
}

/**
 * The timeframe ladder, ascending: the set every surface (chart
 * menu, tester history load, script engine, alerts) shares. Crypto
 * exchanges serve these natively through CCXT where the exchange
 * declares them; Yahoo serves a subset natively and the rest by
 * aggregation (see the Yahoo adapter), so the served set for stocks
 * is the same ladder.
 */
export const CRYPTO_TIMEFRAMES: readonly string[] = [
  '1m',
  '3m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '3h',
  '4h',
  '6h',
  '12h',
  '1d',
  '1w',
  '1M',
]

// The timeframes Yahoo serves for stocks: natively 1m (last ~7
// days), 5m/15m/30m (~60 days), 1h (~2 years), 1d, 1w and 1M; the
// remaining ladder steps (3m, 2h, 3h, 4h, 6h, 12h) are aggregated
// from the next-lower native interval by the Yahoo adapter, so a
// stock pane can sit on any ladder timeframe and load real bars.
export const STOCK_TIMEFRAMES: readonly string[] = [...CRYPTO_TIMEFRAMES]

/**
 * Aggregate an ascending series into a coarser fixed-length
 * timeframe: buckets anchor at UTC midnight (every intraday ladder
 * step divides the day, so buckets never straddle a day boundary),
 * open is the first bar's open, close the last bar's close, high
 * and low the extremes, volume the sum. Bars carry the target
 * timeframe afterwards. Calendar steps (1w, 1M) are never built
 * here -- both data sources serve them natively.
 */
export function resampleCandles(
  candles: readonly Candle[],
  targetTimeframe: string,
): readonly Candle[] {
  const targetMs = timeframeMs(targetTimeframe)
  if (targetMs === undefined || targetTimeframe === '1w' || targetTimeframe === '1M') {
    return candles
  }
  const out: Candle[] = []
  for (const candle of candles) {
    const bucketStart = Math.floor(candle.timeMs / targetMs) * targetMs
    const current = out[out.length - 1]
    if (current === undefined || current.timeMs !== bucketStart) {
      out.push({ ...candle, timeMs: bucketStart, timeframe: targetTimeframe })
      continue
    }
    out[out.length - 1] = {
      ...current,
      high: Math.max(current.high, candle.high),
      low: Math.min(current.low, candle.low),
      close: candle.close,
      volume: current.volume + candle.volume,
    }
  }
  return out
}

// The timeframe a stock pane starts on and falls back to when it
// arrives carrying one Yahoo does not serve.
export const STOCK_TIMEFRAME = '1d'

export function timeframesForSource(source: CandleSource): readonly string[] {
  return source === 'yahoo' ? STOCK_TIMEFRAMES : CRYPTO_TIMEFRAMES
}

export function isTimeframeServed(source: CandleSource, timeframe: string): boolean {
  return timeframesForSource(source).includes(timeframe)
}

/**
 * Every timeframe in the canonical ascending order (CRYPTO_TIMEFRAMES
 * is sorted by duration), each flagged with whether the source
 * serves it. Menus render this single list so an unserved timeframe
 * keeps its sorted place (a stock pane's 4h sits between 1h and 1d)
 * instead of trailing the served ones.
 */
export function timeframeMenuEntries(source: CandleSource): readonly TimeframeMenuEntry[] {
  const served = timeframesForSource(source)
  return CRYPTO_TIMEFRAMES.map((timeframe) => ({
    timeframe,
    served: served.includes(timeframe),
  }))
}

// The registry key both stream ends (server fan-out, client store)
// file a subscription under: one derivation, so the two sides can
// never drift apart on what identifies a stream.
export function streamKey(source: CandleSource, symbolId: string, timeframe: string): string {
  return `${source}|${symbolId}|${timeframe}`
}

export function parseSymbolRef(value: unknown): SymbolRef | undefined {
  const parsed = symbolRefSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}
