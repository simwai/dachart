import { err, from, ok, type Result } from 'super-result'
import { z } from 'zod'

import type { DatabentoHistoricalClient } from './databento-historical-client.interface.js'
import type { DatabentoOhlcvBar } from './databento-ohlcv-bar.interface.js'
import type { DatabentoRangeRequest } from './databento-range-request.interface.js'
import { DATABENTO_DATASET } from './databento-instruments.js'

// The one file that knows Databento's wire format: the Historical
// API's hosts, form fields, basic auth and JSON-lines encoding. It is
// deliberately thin and sits behind the DatabentoHistoricalClient
// port (see that file for the library survey behind this split), so a
// future official or matured client replaces this file alone.
//
// Wire facts, from Databento's Historical API documentation:
// - POST https://hist.databento.com/v0/timeseries.get_range with a
//   form body; start is inclusive, end exclusive.
// - Authentication is HTTP Basic with the API key as the username
//   and an empty password.
// - With encoding=json the answer is one JSON object per line; the
//   header nests under `hd`, and 64-bit values (timestamps, prices)
//   arrive as decimal strings. Prices are fixed-point integers in
//   units of 1e-9; the int64 maximum is Databento's undefined-price
//   sentinel, not a price.

const HISTORICAL_BASE_URL = 'https://hist.databento.com/v0'

const UNDEF_PRICE = '9223372036854775807'

const wireValueSchema = z.union([z.string(), z.number()])

const ohlcvRecordSchema = z.object({
  hd: z.object({ ts_event: wireValueSchema }),
  open: wireValueSchema,
  high: wireValueSchema,
  low: wireValueSchema,
  close: wireValueSchema,
  volume: wireValueSchema,
})

const datasetsSchema = z.array(z.string())

const errorBodySchema = z.object({ error: z.object({ message: z.string() }) })

type WireValue = z.infer<typeof wireValueSchema>

// A fixed-point price as a plain number, or undefined when the wire
// value is Databento's undefined-price sentinel. The sentinel check
// runs on the string form because the value itself exceeds the exact
// integer range of a JS number.
export function fixedPointPriceToNumber(value: WireValue): number | undefined {
  if (isUndefPrice(value)) {
    return undefined
  }
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed / 1e9 : undefined
}

// Whether a wire value is Databento's undefined-price sentinel. Kept
// separate from the conversion because a sentinel bar is skipped,
// while a price that merely fails to parse fails the whole request --
// the two must not be conflated.
export function isUndefPrice(value: WireValue): boolean {
  if (typeof value === 'number') {
    return value >= 9_223_372_036_854_775_807
  }
  return value === UNDEF_PRICE
}

// The bar start as epoch milliseconds. Databento's JSON encoding has
// carried ts_event both as a nanosecond count (decimal string or
// number) and as an ISO-8601 string across client generations; with
// no live key to check against, the parser accepts both rather than
// guessing one and breaking on the other.
export function tsEventToMs(value: WireValue): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.floor(value / 1_000_000) : undefined
  }
  if (/^-?\d+$/.test(value)) {
    return Number(BigInt(value) / 1_000_000n)
  }
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? undefined : parsed
}

// The three readings of one JSON line of a get_range answer: a bar;
// 'undefined-price', a record carrying Databento's no-price sentinel,
// which is a legitimate marker and simply not a bar; or 'invalid', a
// line that does not decode at all. The distinction matters because
// the response parser below skips the sentinel but fails on the
// invalid: a silently skipped undecodable record would be a hole in
// the chart that looks like a market gap, while failing keeps a
// decoding problem visible as a decoding problem.
export type OhlcvRecordLine =
  | { readonly kind: 'bar'; readonly bar: DatabentoOhlcvBar }
  | { readonly kind: 'undefined-price' }
  | { readonly kind: 'invalid' }

export function parseOhlcvRecordLine(line: string): OhlcvRecordLine {
  const json = from(() => JSON.parse(line) as unknown)
  if (!json.ok) {
    return { kind: 'invalid' }
  }
  const parsed = ohlcvRecordSchema.safeParse(json.value)
  if (!parsed.success) {
    return { kind: 'invalid' }
  }
  const record = parsed.data
  const timeMs = tsEventToMs(record.hd.ts_event)
  const volume = Number(record.volume)
  if (timeMs === undefined || !Number.isFinite(volume)) {
    return { kind: 'invalid' }
  }
  const rawPrices = [record.open, record.high, record.low, record.close]
  if (rawPrices.some((value) => isUndefPrice(value))) {
    return { kind: 'undefined-price' }
  }
  const open = fixedPointPriceToNumber(record.open)
  const high = fixedPointPriceToNumber(record.high)
  const low = fixedPointPriceToNumber(record.low)
  const close = fixedPointPriceToNumber(record.close)
  if (open === undefined || high === undefined || low === undefined || close === undefined) {
    return { kind: 'invalid' }
  }
  return { kind: 'bar', bar: { timeMs, open, high, low, close, volume } }
}

export function parseOhlcvResponse(text: string): Result<readonly DatabentoOhlcvBar[], Error> {
  const bars: DatabentoOhlcvBar[] = []
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (trimmed.length === 0) {
      continue
    }
    const parsed = parseOhlcvRecordLine(trimmed)
    if (parsed.kind === 'invalid') {
      return err(new Error('Databento answered with a record that could not be read.'))
    }
    if (parsed.kind === 'bar') {
      bars.push(parsed.bar)
    }
  }
  return ok(bars)
}

function authorizationHeader(apiKey: string): string {
  return `Basic ${Buffer.from(`${apiKey}:`, 'utf8').toString('base64')}`
}

export class HttpDatabentoHistoricalClient implements DatabentoHistoricalClient {
  private readonly _fetch: typeof fetch

  constructor(fetchImpl: typeof fetch = fetch) {
    this._fetch = fetchImpl
  }

  async listDatasets(apiKey: string): Promise<Result<readonly string[], Error>> {
    const response = await from(() =>
      this._fetch(`${HISTORICAL_BASE_URL}/metadata.list_datasets`, {
        headers: { Authorization: authorizationHeader(apiKey) },
      }),
    )
    if (!response.ok) {
      return err(new Error('Databento could not be reached. Check the connection and try again.'))
    }
    const failure = await this._failure(response.value)
    if (failure !== undefined) {
      return err(failure)
    }
    const payload = await from(() => response.value.json())
    if (!payload.ok) {
      return err(new Error('Databento answered with an unreadable response.'))
    }
    const parsed = datasetsSchema.safeParse(payload.value)
    if (!parsed.success) {
      return err(new Error('Databento answered with an unexpected response shape.'))
    }
    return ok(parsed.data)
  }

  async fetchOhlcv(
    apiKey: string,
    request: DatabentoRangeRequest,
  ): Promise<Result<readonly DatabentoOhlcvBar[], Error>> {
    const form = new URLSearchParams({
      dataset: DATABENTO_DATASET,
      symbols: request.symbol,
      stype_in: 'continuous',
      stype_out: 'symbol',
      schema: request.schema,
      start: new Date(request.startMs).toISOString(),
      end: new Date(request.endMs).toISOString(),
      encoding: 'json',
      compression: 'none',
    })
    const response = await from(() =>
      this._fetch(`${HISTORICAL_BASE_URL}/timeseries.get_range`, {
        method: 'POST',
        headers: {
          Authorization: authorizationHeader(apiKey),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      }),
    )
    if (!response.ok) {
      return err(new Error('Databento could not be reached. Check the connection and try again.'))
    }
    const failure = await this._failure(response.value)
    if (failure !== undefined) {
      return err(failure)
    }
    const text = await from(() => response.value.text())
    if (!text.ok) {
      return err(new Error('Databento answered with an unreadable response.'))
    }
    return parseOhlcvResponse(text.value)
  }

  // The user-readable reading of a non-OK answer, or undefined when
  // the answer was fine. The upstream payload never travels further
  // than this: a settings surface shows these words, not Databento's
  // raw error JSON.
  private async _failure(response: Response): Promise<Error | undefined> {
    if (response.ok) {
      return undefined
    }
    if (response.status === 401 || response.status === 403) {
      return new Error(
        'Databento rejected the API key. Check that the key is copied in full and belongs to an active Databento account.',
      )
    }
    const payload = await from(() => response.json())
    if (payload.ok) {
      const parsed = errorBodySchema.safeParse(payload.value)
      if (parsed.success) {
        return new Error(`Databento could not serve the request: ${parsed.data.error.message}`)
      }
    }
    return new Error(`Databento answered with status ${response.status}.`)
  }
}
