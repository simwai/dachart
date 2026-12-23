import { z } from "zod"

export const candleSourceSchema = z.enum(["bybit", "yahoo"])

export type CandleSource = z.infer<typeof candleSourceSchema>

export interface Candle {
  /** Bar open time, epoch milliseconds. */
  readonly timeMs: number
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
  readonly volume: number
  readonly symbolId: string
  readonly timeframe: string
  readonly source: CandleSource
}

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

export interface SanityReport {
  readonly count: number
  readonly firstTimeMs: number
  readonly lastTimeMs: number
  readonly lastClose: number
  readonly newestAgeMinutes: number
  readonly allSane: boolean
  readonly problems: readonly string[]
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
      problems: ["empty series"],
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
      problems: ["series vanished during check"],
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
    case "1m":
      return 60_000
    case "15m":
      return 900_000
    case "1h":
      return 3_600_000
    case "4h":
      return 14_400_000
    case "1d":
      return 86_400_000
    default:
      return undefined
  }
}

export const CRYPTO_TIMEFRAMES: readonly string[] = ["1m", "15m", "1h", "4h", "1d"]

export const STOCK_TIMEFRAME = "1d"

export const SYMBOL_ID_PATTERN = /^[A-Z0-9.]{1,15}$/

export const symbolRefSchema = z.object({
  symbolId: z.string().regex(SYMBOL_ID_PATTERN),
  source: candleSourceSchema,
})

export type SymbolRef = z.infer<typeof symbolRefSchema>

export function parseSymbolRef(value: unknown): SymbolRef | undefined {
  const parsed = symbolRefSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}
