// The library performs Yahoo's EU consent/crumb handshake itself, so no
// key and no manual cookies are needed here.
//
// A Yahoo call can stall for minutes because the library does not bound a
// hung request, while a retry succeeds in under a second; every call
// therefore runs under an explicit timeout with retries.
//
// The v4 class typing collapses chart() to an untyped result, so payloads
// are treated as unknown and narrowed by a runtime shape check before a
// single value is trusted.
import YahooFinance from 'yahoo-finance2'

import { err, ok, type Result } from 'super-result'

import { z } from 'zod'

import { type InsiderTransaction } from '@dachart/shared/insider-transaction.interface.js'
import { type InstitutionalHolder } from '@dachart/shared/institutional-holder.interface.js'
import { type StockFundamentalsData } from '@dachart/shared/stock-fundamentals-data.interface.js'
import { type StockOwnershipData } from '@dachart/shared/stock-ownership-data.interface.js'
import { type StockScoreInputs } from '@dachart/shared/stock-score-inputs.interface.js'
import { type SymbolHit } from '@dachart/shared/symbol-hit.interface.js'

import { resampleCandles, STOCK_TIMEFRAMES, timeframeMs } from '@dachart/shared/candle-helpers.js'
import { SYMBOL_ID_PATTERN, type CandleSource } from '@dachart/shared/candle-schemas.js'
import { type Candle } from '@dachart/shared/candle.interface.js'

import { withRetries } from './async-helpers.js'

import { YahooPayloadError } from './yahoo-payload-error.js'

import type { MarketDataAdapter } from './market-data-adapter.interface.js'

// v4's published types declare the default export as the instance type, but
// at runtime it is the class and the library requires instantiation (its own
// runtime error says: "Call const yahooFinance = new YahooFinance() first").
// This cast states exactly that fact and nothing more.
interface YahooFinanceClient {
  chart(
    symbol: string,
    options: { period1: Date; period2: Date; interval: string; return: string },
  ): Promise<unknown>
  search(query: string, options: { quotesCount: number; newsCount: number }): Promise<unknown>
  quote(symbol: string): Promise<unknown>
  quoteSummary(symbol: string, options: { modules: readonly string[] }): Promise<unknown>
}

const YahooFinanceConstructor = YahooFinance as unknown as new () => YahooFinanceClient

const yahooClient = new YahooFinanceConstructor()

const CALL_TIMEOUT_MS = 30_000

const MAX_ATTEMPTS = 3

const RETRY_DELAY_MS = 500

const DAY_MS = 24 * 60 * 60 * 1000

// Yahoo refuses a window wider than the interval's retention, so each
// timeframe's window stops a step short of the stated limit: 1m bars
// reach back ~7 days, 15m ~60 days, hourly ~730 days, and daily bars
// the full five years the stock charts have always shown (~1,260
// rows, cheap because daily bars are few).
const TIMEFRAME_WINDOWS: Readonly<Record<string, { interval: string; windowMs: number }>> = {
  '1m': { interval: '1m', windowMs: 7 * DAY_MS - 3_600_000 },
  '5m': { interval: '5m', windowMs: 60 * DAY_MS - 3_600_000 },
  '15m': { interval: '15m', windowMs: 60 * DAY_MS - 3_600_000 },
  '30m': { interval: '30m', windowMs: 60 * DAY_MS - 3_600_000 },
  '1h': { interval: '60m', windowMs: 730 * DAY_MS - 3_600_000 },
  '1d': { interval: '1d', windowMs: 5 * 365 * DAY_MS },
  '1w': { interval: '1wk', windowMs: 5 * 365 * DAY_MS },
  '1M': { interval: '1mo', windowMs: 5 * 365 * DAY_MS },
}

// Ladder steps Yahoo has no native interval for, built by
// aggregating the next-lower native interval (3m from 1m; the
// multi-hour steps from 1h). The aggregated series inherits the
// source interval's retention window: a 4h stock series reaches
// exactly as far back as the 1h series it is built from.
const AGGREGATED_FROM: Readonly<Record<string, string>> = {
  '3m': '1m',
  '2h': '1h',
  '3h': '1h',
  '4h': '1h',
  '6h': '1h',
  '12h': '1h',
}

const chartPayloadSchema = z.object({ quotes: z.array(z.unknown()) })

const chartEntrySchema = z.object({
  open: z.number(),
  high: z.number(),
  low: z.number(),
  close: z.number(),
  // A missing or unusable volume reads as 0, never as a skipped candle.
  volume: z.number().catch(0),
  date: z.date(),
})

function parseChartResult(
  raw: unknown,
  symbolId: string,
  timeframe: string,
): Result<Candle[], YahooPayloadError> {
  const payload = chartPayloadSchema.safeParse(raw)
  if (!payload.success) {
    return err(new YahooPayloadError('yahoo chart payload has no quotes array'))
  }
  const candles: Candle[] = []
  for (const entry of payload.data.quotes) {
    const parsed = chartEntrySchema.safeParse(entry)
    if (!parsed.success) {
      continue
    }
    candles.push({
      timeMs: parsed.data.date.getTime(),
      open: parsed.data.open,
      high: parsed.data.high,
      low: parsed.data.low,
      close: parsed.data.close,
      volume: parsed.data.volume,
      symbolId,
      timeframe,
      source: 'yahoo',
    })
  }
  return ok(candles)
}

const searchPayloadSchema = z.object({ quotes: z.array(z.unknown()) })

const searchEntrySchema = z.object({
  symbol: z.string().regex(SYMBOL_ID_PATTERN),
  quoteType: z.enum(['EQUITY', 'ETF', 'FUTURE']),
  // The label falls back longname -> shortname -> symbol; an unusable
  // name is an empty string here, never a skipped hit.
  longname: z.string().min(1).catch(''),
  shortname: z.string().min(1).catch(''),
})

// Yahoo's "=F" symbols are continuous front-month series: the series
// rolls from contract to contract and is never one contract month.
// Yahoo's own shortname names the CURRENT front month ("E-Mini
// S&P 500 Mar 27"), so using it as the label would present the series
// as that single contract. The verified symbols carry a curated
// continuous label; any other future falls back to its Yahoo name
// with the contract-month suffix stripped and the continuous nature
// stated instead.
const FUTURES_LABELS: Readonly<Record<string, string>> = {
  'ES=F': 'S&P 500 E-mini Futures (continuous)',
  'NQ=F': 'Nasdaq-100 E-mini Futures (continuous)',
  'GC=F': 'Gold Futures (continuous)',
  'SI=F': 'Silver Futures (continuous)',
  'CL=F': 'Crude Oil Futures (continuous)',
  'YM=F': 'Dow Jones E-mini Futures (continuous)',
  'RTY=F': 'Russell 2000 E-mini Futures (continuous)',
  'ZB=F': 'U.S. Treasury Bond Futures (continuous)',
}

const CONTRACT_MONTH_SUFFIX =
  /\s*,?\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[-\s]*\d{0,2}$/

function futuresLabel(symbol: string, name: string): string {
  const curated = FUTURES_LABELS[symbol]
  if (curated !== undefined) {
    return curated
  }
  const base = name.replace(CONTRACT_MONTH_SUFFIX, '').trim()
  const named = base === '' ? symbol : base.endsWith('Futures') ? base : `${base} Futures`
  return `${named} (continuous)`
}

function parseSearchResult(raw: unknown): Result<SymbolHit[], YahooPayloadError> {
  const payload = searchPayloadSchema.safeParse(raw)
  if (!payload.success) {
    return err(new YahooPayloadError('yahoo search payload has no quotes array'))
  }
  const hits: SymbolHit[] = []
  for (const entry of payload.data.quotes) {
    const parsed = searchEntrySchema.safeParse(entry)
    if (!parsed.success) {
      continue
    }
    const hit = parsed.data
    const name = hit.longname || hit.shortname || hit.symbol
    hits.push({
      symbolId: hit.symbol,
      source: 'yahoo',
      label: hit.quoteType === 'FUTURE' ? futuresLabel(hit.symbol, name) : name,
    })
  }
  return ok(hits)
}

// One quote call carries every fundamentals field the block shows,
// so quoteSummary's heavier module machinery is not needed. A field
// that is absent or unusable reads as undefined here and as null in
// the result: the block shows a dash for it, never a guess.
const optionalQuoteNumber = z.number().optional().catch(undefined)

const optionalQuoteDate = z.date().optional().catch(undefined)

const quotePayloadSchema = z.object({
  currency: z.string().min(1).optional().catch(undefined),
  regularMarketPrice: optionalQuoteNumber,
  marketCap: optionalQuoteNumber,
  trailingPE: optionalQuoteNumber,
  epsTrailingTwelveMonths: optionalQuoteNumber,
  dividendYield: optionalQuoteNumber,
  trailingAnnualDividendYield: optionalQuoteNumber,
  fiftyTwoWeekHigh: optionalQuoteNumber,
  fiftyTwoWeekLow: optionalQuoteNumber,
  earningsTimestamp: optionalQuoteDate,
  earningsTimestampStart: optionalQuoteDate,
})

function finiteOrNull(value: number | undefined): number | null {
  return value !== undefined && Number.isFinite(value) ? value : null
}

function parseQuoteResult(raw: unknown): Result<StockFundamentalsData, YahooPayloadError> {
  const payload = quotePayloadSchema.safeParse(raw)
  if (!payload.success) {
    return err(new YahooPayloadError('yahoo quote payload does not match the expected shape'))
  }
  const quote = payload.data
  // Yahoo names the upcoming earnings date either directly or as the
  // start of its estimate window. A date that has already passed is
  // a stale leftover, not a next date, so it reads as missing.
  const earnings = quote.earningsTimestampStart ?? quote.earningsTimestamp
  const earningsDate =
    earnings !== undefined && earnings.getTime() >= new Date().setUTCHours(0, 0, 0, 0)
      ? earnings.toISOString().slice(0, 10)
      : null
  return ok({
    currency: quote.currency ?? null,
    price: finiteOrNull(quote.regularMarketPrice),
    marketCap: finiteOrNull(quote.marketCap),
    trailingPe: finiteOrNull(quote.trailingPE),
    epsTtm: finiteOrNull(quote.epsTrailingTwelveMonths),
    // Yahoo reports its two yield fields in different units: the
    // plain yield is a percentage (0.31 means 0.31%), the trailing
    // annual yield a fraction (0.0031). Both are normalised to the
    // fraction the response contract promises; the plain field wins
    // where a symbol reports both.
    dividendYield: finiteOrNull(
      quote.dividendYield !== undefined
        ? quote.dividendYield / 100
        : quote.trailingAnnualDividendYield,
    ),
    fiftyTwoWeekHigh: finiteOrNull(quote.fiftyTwoWeekHigh),
    fiftyTwoWeekLow: finiteOrNull(quote.fiftyTwoWeekLow),
    nextEarningsDate: earningsDate,
  })
}

// The score's inputs live one level deeper than the fundamentals
// block's: quoteSummary's modules carry the balance-sheet, growth and
// analyst fields, while the price and per-share figures the checks
// compare against still come from quote(). Both payloads are narrowed
// field by field like the quote payload above: an absent or unusable
// field reads as null and its check simply does not run.
const SCORE_SUMMARY_MODULES = [
  'summaryDetail',
  'defaultKeyStatistics',
  'financialData',
  'assetProfile',
  'recommendationTrend',
] as const

const summaryModuleSchema = z
  .object({
    priceToSalesTrailing12Months: optionalQuoteNumber,
    payoutRatio: optionalQuoteNumber,
    dividendYield: optionalQuoteNumber,
    dividendRate: optionalQuoteNumber,
    pegRatio: optionalQuoteNumber,
    enterpriseToEbitda: optionalQuoteNumber,
    sharesOutstanding: optionalQuoteNumber,
    targetMeanPrice: optionalQuoteNumber,
    targetHighPrice: optionalQuoteNumber,
    targetLowPrice: optionalQuoteNumber,
    recommendationMean: optionalQuoteNumber,
    numberOfAnalystOpinions: optionalQuoteNumber,
    totalCash: optionalQuoteNumber,
    totalDebt: optionalQuoteNumber,
    debtToEquity: optionalQuoteNumber,
    currentRatio: optionalQuoteNumber,
    quickRatio: optionalQuoteNumber,
    returnOnEquity: optionalQuoteNumber,
    returnOnAssets: optionalQuoteNumber,
    revenueGrowth: optionalQuoteNumber,
    earningsGrowth: optionalQuoteNumber,
    operatingMargins: optionalQuoteNumber,
    profitMargins: optionalQuoteNumber,
    freeCashflow: optionalQuoteNumber,
    totalRevenue: optionalQuoteNumber,
    sector: z.string().min(1).optional().catch(undefined),
  })
  .optional()
  .catch(undefined)

const recommendationTrendSchema = z
  .object({
    trend: z
      .array(
        z.object({
          period: z.string().optional().catch(undefined),
          strongBuy: optionalQuoteNumber,
          buy: optionalQuoteNumber,
          hold: optionalQuoteNumber,
          sell: optionalQuoteNumber,
          strongSell: optionalQuoteNumber,
        }),
      )
      .optional()
      .catch(undefined),
  })
  .optional()
  .catch(undefined)

const quoteSummaryPayloadSchema = z.object({
  summaryDetail: summaryModuleSchema,
  defaultKeyStatistics: summaryModuleSchema,
  financialData: summaryModuleSchema,
  assetProfile: summaryModuleSchema,
  recommendationTrend: recommendationTrendSchema,
})

const scoreQuotePayloadSchema = z.object({
  currency: z.string().min(1).optional().catch(undefined),
  regularMarketPrice: optionalQuoteNumber,
  trailingPE: optionalQuoteNumber,
  forwardPE: optionalQuoteNumber,
  epsTrailingTwelveMonths: optionalQuoteNumber,
  epsForward: optionalQuoteNumber,
  priceToBook: optionalQuoteNumber,
})

function parseScoreInputs(
  summaryRaw: unknown,
  quoteRaw: unknown,
): Result<StockScoreInputs, YahooPayloadError> {
  const summary = quoteSummaryPayloadSchema.safeParse(summaryRaw)
  if (!summary.success) {
    return err(
      new YahooPayloadError('yahoo quoteSummary payload does not match the expected shape'),
    )
  }
  const quoteParsed = scoreQuotePayloadSchema.safeParse(quoteRaw)
  if (!quoteParsed.success) {
    return err(new YahooPayloadError('yahoo quote payload does not match the expected shape'))
  }
  const detail = summary.data.summaryDetail
  const keyStatistics = summary.data.defaultKeyStatistics
  const financial = summary.data.financialData
  const currentTrend = summary.data.recommendationTrend?.trend?.find(
    (entry) => entry.period === '0m',
  )
  // ETFs and funds answer quoteSummary without a financialData
  // module; a module that carries none of its load-bearing fields
  // counts as absent for the same reason.
  const hasFinancialData =
    financial !== undefined &&
    [
      financial.totalCash,
      financial.totalDebt,
      financial.freeCashflow,
      financial.returnOnEquity,
      financial.revenueGrowth,
      financial.currentRatio,
    ].some((value) => value !== undefined)
  return ok({
    currency: quoteParsed.data.currency ?? null,
    price: finiteOrNull(quoteParsed.data.regularMarketPrice),
    trailingPe: finiteOrNull(quoteParsed.data.trailingPE),
    forwardPe: finiteOrNull(quoteParsed.data.forwardPE),
    epsTtm: finiteOrNull(quoteParsed.data.epsTrailingTwelveMonths),
    epsForward: finiteOrNull(quoteParsed.data.epsForward),
    priceToBook: finiteOrNull(quoteParsed.data.priceToBook),
    priceToSales: finiteOrNull(detail?.priceToSalesTrailing12Months),
    // summaryDetail's yield is a fraction (0.0031), unlike quote()'s
    // percent-named field; the score takes it from here directly.
    dividendYield: finiteOrNull(detail?.dividendYield),
    dividendRate: finiteOrNull(detail?.dividendRate),
    payoutRatio: finiteOrNull(detail?.payoutRatio),
    pegRatio: finiteOrNull(keyStatistics?.pegRatio),
    enterpriseToEbitda: finiteOrNull(keyStatistics?.enterpriseToEbitda),
    sharesOutstanding: finiteOrNull(keyStatistics?.sharesOutstanding),
    totalCash: finiteOrNull(financial?.totalCash),
    totalDebt: finiteOrNull(financial?.totalDebt),
    // Yahoo reports debtToEquity as a percent number (84.3 means
    // 0.84x); the ratio the checks threshold against is fixed here,
    // at the boundary, like every other unit in this adapter.
    debtToEquity:
      financial?.debtToEquity !== undefined && Number.isFinite(financial.debtToEquity)
        ? financial.debtToEquity / 100
        : null,
    currentRatio: finiteOrNull(financial?.currentRatio),
    quickRatio: finiteOrNull(financial?.quickRatio),
    returnOnEquity: finiteOrNull(financial?.returnOnEquity),
    returnOnAssets: finiteOrNull(financial?.returnOnAssets),
    revenueGrowth: finiteOrNull(financial?.revenueGrowth),
    earningsGrowth: finiteOrNull(financial?.earningsGrowth),
    operatingMargins: finiteOrNull(financial?.operatingMargins),
    profitMargins: finiteOrNull(financial?.profitMargins),
    freeCashflow: finiteOrNull(financial?.freeCashflow),
    totalRevenue: finiteOrNull(financial?.totalRevenue),
    sector: summary.data.assetProfile?.sector ?? null,
    hasFinancialData,
    recommendationMean: finiteOrNull(financial?.recommendationMean),
    targetMeanPrice: finiteOrNull(financial?.targetMeanPrice),
    targetHighPrice: finiteOrNull(financial?.targetHighPrice),
    targetLowPrice: finiteOrNull(financial?.targetLowPrice),
    analystOpinions: finiteOrNull(financial?.numberOfAnalystOpinions),
    strongBuyCount: finiteOrNull(currentTrend?.strongBuy),
    buyCount: finiteOrNull(currentTrend?.buy),
    holdCount: finiteOrNull(currentTrend?.hold),
    sellCount: finiteOrNull(currentTrend?.sell),
    strongSellCount: finiteOrNull(currentTrend?.strongSell),
  })
}

// Insider and institutional data live in their own quoteSummary
// modules. The narrowing follows the score payload's pattern, with
// two boundary fixes of its own: holder names arrive padded with
// trailing spaces and are trimmed here, and a transaction's side is
// read from the source's own wording -- only a text that plainly
// starts with "Purchase" or "Sale" classifies, so option exercises,
// grants and the rows the source leaves undescribed stay "other"
// instead of being guessed into the net read.
const OWNERSHIP_SUMMARY_MODULES = [
  'insiderTransactions',
  'institutionOwnership',
  'majorHoldersBreakdown',
] as const

const MAX_INSIDER_TRANSACTIONS = 100

const MAX_INSTITUTIONAL_HOLDERS = 10

const insiderTransactionEntrySchema = z
  .object({
    filerName: z.string().min(1).optional().catch(undefined),
    filerRelation: z.string().min(1).optional().catch(undefined),
    transactionText: z.string().optional().catch(undefined),
    shares: optionalQuoteNumber,
    value: optionalQuoteNumber,
    startDate: z.date().optional().catch(undefined),
  })
  .optional()
  .catch(undefined)

const institutionalHolderEntrySchema = z
  .object({
    organization: z.string().min(1).optional().catch(undefined),
    reportDate: z.date().optional().catch(undefined),
    position: optionalQuoteNumber,
    pctHeld: optionalQuoteNumber,
    pctChange: optionalQuoteNumber,
  })
  .optional()
  .catch(undefined)

const ownershipSummaryPayloadSchema = z.object({
  insiderTransactions: z
    .object({
      transactions: z.array(insiderTransactionEntrySchema).optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
  institutionOwnership: z
    .object({
      ownershipList: z.array(institutionalHolderEntrySchema).optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
  majorHoldersBreakdown: z
    .object({
      institutionsPercentHeld: optionalQuoteNumber,
      institutionsCount: optionalQuoteNumber,
    })
    .optional()
    .catch(undefined),
})

const currencyQuotePayloadSchema = z.object({
  currency: z.string().min(1).optional().catch(undefined),
})

function classifyInsiderKind(transactionText: string | undefined): InsiderTransaction['kind'] {
  const wording = (transactionText ?? '').trim().toLowerCase()
  if (wording.startsWith('purchase')) {
    return 'buy'
  }
  if (wording.startsWith('sale')) {
    return 'sell'
  }
  return 'other'
}

function parseOwnership(
  summaryRaw: unknown,
  quoteRaw: unknown,
): Result<StockOwnershipData, YahooPayloadError> {
  const summary = ownershipSummaryPayloadSchema.safeParse(summaryRaw)
  if (!summary.success) {
    return err(
      new YahooPayloadError('yahoo quoteSummary payload does not match the expected shape'),
    )
  }
  const quoteParsed = currencyQuotePayloadSchema.safeParse(quoteRaw)
  if (!quoteParsed.success) {
    return err(new YahooPayloadError('yahoo quote payload does not match the expected shape'))
  }
  const transactions: InsiderTransaction[] = []
  for (const entry of summary.data.insiderTransactions?.transactions ?? []) {
    // A row without a filer or a date cannot be placed honestly --
    // it names nobody and belongs to no point in time -- so it is
    // dropped here rather than rendered with invented neighbours.
    if (entry === undefined || entry.filerName === undefined || entry.startDate === undefined) {
      continue
    }
    transactions.push({
      filerName: entry.filerName.trim(),
      filerRelation: entry.filerRelation?.trim() || null,
      date: entry.startDate.toISOString().slice(0, 10),
      kind: classifyInsiderKind(entry.transactionText),
      shares: finiteOrNull(entry.shares),
      value: finiteOrNull(entry.value),
      transactionText: entry.transactionText?.trim() || null,
    })
  }
  transactions.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  const holders: InstitutionalHolder[] = []
  for (const entry of summary.data.institutionOwnership?.ownershipList ?? []) {
    if (entry === undefined || entry.organization === undefined || entry.reportDate === undefined) {
      continue
    }
    holders.push({
      organization: entry.organization.trim(),
      reportDate: entry.reportDate.toISOString().slice(0, 10),
      shares: finiteOrNull(entry.position),
      pctHeld: finiteOrNull(entry.pctHeld),
      pctChange: finiteOrNull(entry.pctChange),
    })
  }
  return ok({
    currency: quoteParsed.data.currency ?? null,
    insiderTransactions: transactions.slice(0, MAX_INSIDER_TRANSACTIONS),
    institutionalHolders: holders.slice(0, MAX_INSTITUTIONAL_HOLDERS),
    institutionsPercentHeld: finiteOrNull(
      summary.data.majorHoldersBreakdown?.institutionsPercentHeld,
    ),
    institutionsCount: finiteOrNull(summary.data.majorHoldersBreakdown?.institutionsCount),
  })
}

// Yahoo serves no 1-minute bars for its futures symbols (verified
// live 2026-12-31: every "=F" symbol answers zero 1m quotes while 5m
// and up are full, where equities answer thousands). The 1m timeframe
// and the 3m aggregation built on it are therefore refused for
// futures: an empty series would read as a market with no data, which
// is a different claim than a feed that does not carry the interval.
const FUTURES_UNSERVED_TIMEFRAMES: ReadonlySet<string> = new Set(['1m', '3m'])

function isFuturesSymbol(symbolId: string): boolean {
  return symbolId.endsWith('=F')
}

export class YahooAdapter implements MarketDataAdapter {
  readonly source: CandleSource = 'yahoo'

  async fetchCandles(
    symbolId: string,
    timeframe: string,
    limit?: number,
  ): Promise<Result<readonly Candle[], Error>> {
    const spec = this._specFor(timeframe)
    if (spec === undefined) {
      return err(
        new Error(
          `yahoo adapter does not serve timeframe ${timeframe} (serves ${STOCK_TIMEFRAMES.join(', ')})`,
        ),
      )
    }
    const unserved = this._futuresTimeframeError(symbolId, timeframe)
    if (unserved !== undefined) {
      return err(unserved)
    }
    const period2 = new Date()
    const period1 = new Date(period2.getTime() - spec.windowMs)
    const attempted = await this._fetchTimeframe(symbolId, timeframe, period1, period2)
    if (!attempted.ok) {
      return attempted
    }
    if (limit === undefined) {
      return ok(attempted.value)
    }
    return ok(attempted.value.slice(Math.max(0, attempted.value.length - limit)))
  }

  // The page of bars ending at or before endMs: the window ending at
  // endMs is fetched whole (Yahoo has no paging cursor) and the page
  // is its newest `limit` bars whose bar end is at or before endMs.
  // Near a timeframe's retention edge the window holds fewer bars
  // than the page asked for, which the caller reads as exhaustion.
  async fetchCandlesBefore(
    symbolId: string,
    timeframe: string,
    endMs: number,
    limit: number,
  ): Promise<Result<readonly Candle[], Error>> {
    const spec = this._specFor(timeframe)
    const step = timeframeMs(timeframe)
    if (spec === undefined || step === undefined) {
      return err(
        new Error(
          `yahoo adapter does not serve timeframe ${timeframe} (serves ${STOCK_TIMEFRAMES.join(', ')})`,
        ),
      )
    }
    const unserved = this._futuresTimeframeError(symbolId, timeframe)
    if (unserved !== undefined) {
      return err(unserved)
    }
    const period2 = new Date(endMs)
    const period1 = new Date(endMs - spec.windowMs)
    const attempted = await this._fetchTimeframe(symbolId, timeframe, period1, period2)
    if (!attempted.ok) {
      return attempted
    }
    const ended = attempted.value.filter((candle) => candle.timeMs + step <= endMs)
    return ok(ended.slice(Math.max(0, ended.length - limit)))
  }

  /** The refusal for a futures timeframe Yahoo does not carry, or
   * undefined when the pair is served. */
  private _futuresTimeframeError(symbolId: string, timeframe: string): Error | undefined {
    if (!isFuturesSymbol(symbolId) || !FUTURES_UNSERVED_TIMEFRAMES.has(timeframe)) {
      return undefined
    }
    return new Error(
      `yahoo serves no ${timeframe} bars for futures symbol ${symbolId} (5m and up are available)`,
    )
  }

  /** The window spec a timeframe fetches with: its own for a native
   * interval, its aggregation source's for an aggregated one. */
  private _specFor(timeframe: string): { interval: string; windowMs: number } | undefined {
    const source = AGGREGATED_FROM[timeframe] ?? timeframe
    return TIMEFRAME_WINDOWS[source]
  }

  /** Fetch a timeframe's bars over a window, aggregating from the
   * native source interval when the timeframe has none of its own. */
  private async _fetchTimeframe(
    symbolId: string,
    timeframe: string,
    period1: Date,
    period2: Date,
  ): Promise<Result<readonly Candle[], Error>> {
    const source = AGGREGATED_FROM[timeframe] ?? timeframe
    const spec = TIMEFRAME_WINDOWS[source]
    if (spec === undefined) {
      return err(new Error(`yahoo adapter does not serve timeframe ${timeframe}`))
    }
    const fetched = await this._fetchWindow(symbolId, source, spec.interval, period1, period2)
    if (!fetched.ok || source === timeframe) {
      return fetched
    }
    return ok(resampleCandles(fetched.value, timeframe))
  }

  async searchSymbols(query: string, limit: number): Promise<Result<readonly SymbolHit[], Error>> {
    const attempted = await this._withRetries(async () =>
      parseSearchResult(await yahooClient.search(query, { quotesCount: limit, newsCount: 0 })),
    )
    return attempted
  }

  async fetchFundamentals(symbolId: string): Promise<Result<StockFundamentalsData, Error>> {
    const attempted = await this._withRetries(async () =>
      parseQuoteResult(await yahooClient.quote(symbolId)),
    )
    return attempted
  }

  async fetchOwnership(symbolId: string): Promise<Result<StockOwnershipData, Error>> {
    const attempted = await this._withRetries(async () => {
      const [summary, quote] = await Promise.all([
        yahooClient.quoteSummary(symbolId, { modules: OWNERSHIP_SUMMARY_MODULES }),
        yahooClient.quote(symbolId),
      ])
      return parseOwnership(summary, quote)
    })
    return attempted
  }

  async fetchScoreInputs(symbolId: string): Promise<Result<StockScoreInputs, Error>> {
    const attempted = await this._withRetries(async () => {
      const [summary, quote] = await Promise.all([
        yahooClient.quoteSummary(symbolId, { modules: SCORE_SUMMARY_MODULES }),
        yahooClient.quote(symbolId),
      ])
      return parseScoreInputs(summary, quote)
    })
    return attempted
  }

  private async _fetchWindow(
    symbolId: string,
    timeframe: string,
    interval: string,
    period1: Date,
    period2: Date,
  ): Promise<Result<readonly Candle[], Error>> {
    const attempted = await this._withRetries(async () =>
      parseChartResult(
        await yahooClient.chart(symbolId, {
          period1,
          period2,
          interval,
          return: 'array',
        }),
        symbolId,
        timeframe,
      ),
    )
    return attempted
  }

  private async _withRetries<T, E>(
    operation: () => Promise<Result<T, E>>,
  ): Promise<Result<T, E | Error>> {
    return withRetries(operation, {
      timeoutMs: CALL_TIMEOUT_MS,
      maxAttempts: MAX_ATTEMPTS,
      retryDelayMs: RETRY_DELAY_MS,
      timeoutLabel: 'yahoo',
      errorLabel: 'yahoo',
    })
  }
}
