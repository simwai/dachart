import { err, ok, type Result } from 'super-result'
import { describe, expect, it } from 'vitest'

import {
  DatabentoAdapter,
  databentoSchemaFor,
  nativeDatabentoTimeframe,
} from '../apps/server/src/data/databento-adapter.js'
import type { DatabentoHistoricalClient } from '../apps/server/src/data/databento-historical-client.interface.js'
import type { DatabentoOhlcvBar } from '../apps/server/src/data/databento-ohlcv-bar.interface.js'
import type { DatabentoRangeRequest } from '../apps/server/src/data/databento-range-request.interface.js'
import {
  fixedPointPriceToNumber,
  HttpDatabentoHistoricalClient,
  parseOhlcvRecordLine,
  parseOhlcvResponse,
  tsEventToMs,
} from '../apps/server/src/data/databento-http-client.js'
import {
  databentoContinuousSymbol,
  databentoInstrument,
} from '../apps/server/src/data/databento-instruments.js'
import { createDatabentoPlugin } from '../apps/server/src/data/databento-plugin.js'

const NOW = Date.UTC(2026, 11, 30, 12, 0, 0)
const MINUTE = 60_000
const HOUR = 3_600_000

class StubClient implements DatabentoHistoricalClient {
  readonly rangeRequests: Array<{ apiKey: string; request: DatabentoRangeRequest }> = []
  readonly datasetKeys: string[] = []
  datasets: Result<readonly string[], Error> = ok(['GLBX.MDP3', 'XNAS.ITCH'])
  bars: Result<readonly DatabentoOhlcvBar[], Error> = ok([])

  async listDatasets(apiKey: string): Promise<Result<readonly string[], Error>> {
    this.datasetKeys.push(apiKey)
    return this.datasets
  }

  async fetchOhlcv(
    apiKey: string,
    request: DatabentoRangeRequest,
  ): Promise<Result<readonly DatabentoOhlcvBar[], Error>> {
    this.rangeRequests.push({ apiKey, request })
    return this.bars
  }
}

function adapterWith(
  client: StubClient,
  apiKey: string | undefined = 'db-test-key',
): DatabentoAdapter {
  return new DatabentoAdapter({
    client,
    apiKeyProvider: async () => apiKey,
    nowMs: () => NOW,
  })
}

function bar(timeMs: number, close = 5000): DatabentoOhlcvBar {
  return { timeMs, open: close - 1, high: close + 2, low: close - 2, close, volume: 100 }
}

describe('databentoContinuousSymbol', () => {
  it('resolves a root to its calendar front-month continuous symbol', () => {
    // '.c.0' is the calendar roll: the volume and open-interest rolls
    // are only knowable after the fact, so a series on them would
    // rewrite its own past.
    expect(databentoContinuousSymbol('ES')).toBe('ES.c.0')
    expect(databentoContinuousSymbol('NQ')).toBe('NQ.c.0')
    expect(databentoContinuousSymbol('GC')).toBe('GC.c.0')
    expect(databentoContinuousSymbol('MGC')).toBe('MGC.c.0')
  })

  it('refuses roots outside the curated catalogue', () => {
    expect(databentoContinuousSymbol('BTC')).toBeUndefined()
    expect(databentoInstrument('CL')).toBeUndefined()
  })
})

describe('nativeDatabentoTimeframe', () => {
  it('serves the three native schemas natively', () => {
    expect(nativeDatabentoTimeframe('1m')).toBe('1m')
    expect(nativeDatabentoTimeframe('1h')).toBe('1h')
    expect(nativeDatabentoTimeframe('1d')).toBe('1d')
    expect(databentoSchemaFor('1m')).toBe('ohlcv-1m')
    expect(databentoSchemaFor('1h')).toBe('ohlcv-1h')
    expect(databentoSchemaFor('1d')).toBe('ohlcv-1d')
  })

  it('aggregates the ladder steps between the native schemas', () => {
    expect(nativeDatabentoTimeframe('15m')).toBe('1m')
    expect(nativeDatabentoTimeframe('30m')).toBe('1m')
    expect(nativeDatabentoTimeframe('4h')).toBe('1h')
    expect(nativeDatabentoTimeframe('12h')).toBe('1h')
  })

  it('leaves calendar steps unserved rather than approximating them', () => {
    expect(nativeDatabentoTimeframe('1w')).toBeUndefined()
    expect(nativeDatabentoTimeframe('1M')).toBeUndefined()
    expect(nativeDatabentoTimeframe('7m')).toBeUndefined()
  })
})

describe('DatabentoAdapter.fetchCandles', () => {
  it('requests the continuous symbol at the native schema and maps the bars', async () => {
    const client = new StubClient()
    client.bars = ok([bar(NOW - 2 * HOUR, 4990), bar(NOW - HOUR, 5000)])
    const result = await adapterWith(client).fetchCandles('ES', '1h', 2)
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(result.value).toHaveLength(2)
    expect(result.value[0]).toMatchObject({
      timeMs: NOW - 2 * HOUR,
      close: 4990,
      symbolId: 'ES',
      timeframe: '1h',
      source: 'databento',
    })
    const sent = client.rangeRequests[0]
    expect(sent?.apiKey).toBe('db-test-key')
    expect(sent?.request.symbol).toBe('ES.c.0')
    expect(sent?.request.schema).toBe('ohlcv-1h')
    expect(sent?.request.endMs).toBe(NOW)
    // The window carries the calendar allowance: CME does not trade
    // every hour of the week, so the fetch reaches 1.6x the bar count.
    expect(sent?.request.startMs).toBe(NOW - Math.ceil(2 * HOUR * 1.6))
  })

  it('drops the bar whose interval is still running at request time', async () => {
    const client = new StubClient()
    // The newest bar opened 30 minutes ago on a 1h timeframe: its
    // interval ends half an hour in the future, so it is forming and
    // must not reach the chart (closed candles only).
    client.bars = ok([bar(NOW - 2 * HOUR, 4990), bar(NOW - 30 * MINUTE, 5000)])
    const result = await adapterWith(client).fetchCandles('ES', '1h', 2)
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(result.value.map((candle) => candle.timeMs)).toEqual([NOW - 2 * HOUR])
  })

  it('builds 15m bars from closed 1m bars only', async () => {
    const client = new StubClient()
    const minutes: DatabentoOhlcvBar[] = []
    for (let index = 15; index >= 1; index -= 1) {
      minutes.push(bar(NOW - index * MINUTE, 5000 + (15 - index)))
    }
    // A forming minute on top: opened 30 seconds ago. If it leaked
    // in, the bucket close would be its 9999.
    minutes.push(bar(NOW - 30_000, 9999))
    client.bars = ok(minutes)
    const result = await adapterWith(client).fetchCandles('ES', '15m', 1)
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(client.rangeRequests[0]?.request.schema).toBe('ohlcv-1m')
    expect(result.value).toHaveLength(1)
    expect(result.value[0]).toMatchObject({
      timeMs: NOW - 15 * MINUTE,
      open: 4999,
      close: 5014,
      volume: 1500,
      timeframe: '15m',
    })
  })

  it('errs on an instrument outside the catalogue and on a calendar timeframe', async () => {
    const adapter = adapterWith(new StubClient())
    const symbol = await adapter.fetchCandles('CL', '1h')
    expect(symbol.ok).toBe(false)
    if (!symbol.ok) {
      expect(symbol.error.message).toContain('serves no instrument CL')
    }
    const timeframe = await adapter.fetchCandles('ES', '1w')
    expect(timeframe.ok).toBe(false)
    if (!timeframe.ok) {
      expect(timeframe.error.message).toContain('serves no 1w candles')
    }
  })

  it('propagates an upstream key rejection as an error, not an empty series', async () => {
    const client = new StubClient()
    client.bars = err(new Error('Databento rejected the API key. Check that the key is copied.'))
    const result = await adapterWith(client).fetchCandles('ES', '1h')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toContain('rejected the API key')
    }
  })
})

describe('DatabentoAdapter.fetchCandlesBefore', () => {
  it('serves only bars whose end is at or before the page end', async () => {
    const client = new StubClient()
    client.bars = ok([
      bar(NOW - 3 * HOUR, 4980),
      bar(NOW - 2 * HOUR, 4990),
      bar(NOW - HOUR, 5000),
      // Ends an hour after the page end: not part of this page.
      bar(NOW, 5010),
    ])
    const result = await adapterWith(client).fetchCandlesBefore('NQ', '1h', NOW, 10)
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(client.rangeRequests[0]?.request.endMs).toBe(NOW)
    expect(result.value.map((candle) => candle.timeMs)).toEqual([
      NOW - 3 * HOUR,
      NOW - 2 * HOUR,
      NOW - HOUR,
    ])
  })
})

describe('DatabentoAdapter without a connected key', () => {
  it('stays silent in search and errs honestly on candles', async () => {
    const adapter = new DatabentoAdapter({
      client: new StubClient(),
      apiKeyProvider: async () => undefined,
      nowMs: () => NOW,
    })
    const search = await adapter.searchSymbols('ES', 6)
    expect(search.ok).toBe(true)
    if (search.ok) {
      expect(search.value).toEqual([])
    }
    const candles = await adapter.fetchCandles('ES', '1h')
    expect(candles.ok).toBe(false)
    if (!candles.ok) {
      expect(candles.error.message).toContain('not connected')
    }
  })
})

describe('DatabentoAdapter.searchSymbols', () => {
  it('finds the curated futures by root and names the feed', async () => {
    const adapter = adapterWith(new StubClient())
    const es = await adapter.searchSymbols('ES', 6)
    expect(es.ok).toBe(true)
    if (es.ok) {
      expect(es.value[0]).toMatchObject({
        symbolId: 'ES',
        source: 'databento',
        sourceName: 'Databento',
      })
      expect(es.value[0]?.label).toContain('E-mini S&P 500')
    }
    const gc = await adapter.searchSymbols('GC', 6)
    expect(gc.ok).toBe(true)
    if (gc.ok) {
      expect(gc.value.map((hit) => hit.symbolId)).toContain('GC')
    }
    const none = await adapter.searchSymbols('ZZZZ', 6)
    expect(none.ok).toBe(true)
    if (none.ok) {
      expect(none.value).toEqual([])
    }
  })
})

describe('Databento wire decoding', () => {
  it('converts fixed-point prices and rejects the undefined sentinel', () => {
    expect(fixedPointPriceToNumber('5000250000000')).toBe(5000.25)
    expect(fixedPointPriceToNumber(1234500000000)).toBe(1234.5)
    expect(fixedPointPriceToNumber('9223372036854775807')).toBeUndefined()
    expect(fixedPointPriceToNumber('not-a-price')).toBeUndefined()
  })

  it('reads ts_event as nanoseconds or as an ISO string', () => {
    expect(tsEventToMs('1767000000000000000')).toBe(1767000000000)
    expect(tsEventToMs('2026-12-30T12:00:00.000000000Z')).toBe(NOW)
    expect(tsEventToMs('garbage')).toBeUndefined()
  })

  it('classifies record lines: bar, undefined-price, invalid', () => {
    const line = JSON.stringify({
      hd: { ts_event: '1767000000000000000', rtype: 33, publisher_id: 1, instrument_id: 1 },
      open: '4999000000000',
      high: '5002000000000',
      low: '4998000000000',
      close: '5000000000000',
      volume: '1234',
    })
    const parsed = parseOhlcvRecordLine(line)
    expect(parsed.kind).toBe('bar')
    if (parsed.kind === 'bar') {
      expect(parsed.bar).toEqual({
        timeMs: 1767000000000,
        open: 4999,
        high: 5002,
        low: 4998,
        close: 5000,
        volume: 1234,
      })
    }
    const sentinel = JSON.stringify({
      hd: { ts_event: '1767000000000000000' },
      open: '9223372036854775807',
      high: '9223372036854775807',
      low: '9223372036854775807',
      close: '9223372036854775807',
      volume: '0',
    })
    expect(parseOhlcvRecordLine(sentinel).kind).toBe('undefined-price')
    expect(parseOhlcvRecordLine('{not json').kind).toBe('invalid')
  })

  it('parses a whole response and fails it on one undecodable line', () => {
    const line = (close: string): string =>
      JSON.stringify({
        hd: { ts_event: '1767000000000000000' },
        open: close,
        high: close,
        low: close,
        close,
        volume: '1',
      })
    const parsed = parseOhlcvResponse(`${line('5000000000000')}\n\n${line('5001000000000')}\n`)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.value).toHaveLength(2)
    }
    const broken = parseOhlcvResponse(`${line('5000000000000')}\n{broken`)
    expect(broken.ok).toBe(false)
  })
})

describe('HttpDatabentoHistoricalClient', () => {
  function stubFetch(
    handler: (url: string, init?: RequestInit) => Promise<Response>,
  ): typeof fetch {
    return async (input: unknown, init?: RequestInit) => handler(String(input), init)
  }

  it('lists datasets with the key as basic-auth username', async () => {
    let seenUrl = ''
    let seenAuth = ''
    const client = new HttpDatabentoHistoricalClient(
      stubFetch(async (url, init) => {
        seenUrl = url
        seenAuth = String((init?.headers as Record<string, string>)['Authorization'])
        return new Response(JSON.stringify(['GLBX.MDP3', 'XNAS.ITCH']), { status: 200 })
      }),
    )
    const result = await client.listDatasets('db-secret')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toContain('GLBX.MDP3')
    }
    expect(seenUrl).toBe('https://hist.databento.com/v0/metadata.list_datasets')
    expect(seenAuth).toBe(`Basic ${Buffer.from('db-secret:', 'utf8').toString('base64')}`)
  })

  it('turns a 401 into a user-readable key rejection', async () => {
    const client = new HttpDatabentoHistoricalClient(
      stubFetch(async () => new Response('{}', { status: 401 })),
    )
    const result = await client.listDatasets('db-wrong')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toContain('rejected the API key')
    }
  })

  it('posts the range form with continuous symbology and decodes the lines', async () => {
    let seenBody = ''
    const client = new HttpDatabentoHistoricalClient(
      stubFetch(async (_url, init) => {
        seenBody = typeof init?.body === 'string' ? init.body : ''
        const line = JSON.stringify({
          hd: { ts_event: '1767000000000000000' },
          open: '5000000000000',
          high: '5001000000000',
          low: '4999000000000',
          close: '5000500000000',
          volume: '42',
        })
        return new Response(`${line}\n`, { status: 200 })
      }),
    )
    const result = await client.fetchOhlcv('db-secret', {
      symbol: 'ES.c.0',
      schema: 'ohlcv-1h',
      startMs: NOW - HOUR,
      endMs: NOW,
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value[0]).toMatchObject({ timeMs: 1767000000000, close: 5000.5, volume: 42 })
    }
    const form = new URLSearchParams(seenBody)
    expect(form.get('dataset')).toBe('GLBX.MDP3')
    expect(form.get('symbols')).toBe('ES.c.0')
    expect(form.get('stype_in')).toBe('continuous')
    expect(form.get('schema')).toBe('ohlcv-1h')
    expect(form.get('encoding')).toBe('json')
    expect(form.get('start')).toBe(new Date(NOW - HOUR).toISOString())
    expect(form.get('end')).toBe(new Date(NOW).toISOString())
  })
})

describe('createDatabentoPlugin', () => {
  it('declares the bring-your-own-key credential and carries an adapter', () => {
    const plugin = createDatabentoPlugin({
      client: new StubClient(),
      apiKeyProvider: async () => undefined,
      nowMs: () => NOW,
    })
    expect(plugin.source).toBe('databento')
    expect(plugin.serves).toBe('candles')
    expect(plugin.credential?.fields).toEqual([
      { key: 'apiKey', label: 'Databento API key', kind: 'secret', options: [] },
    ])
    expect(plugin.adapter).toBeInstanceOf(DatabentoAdapter)
  })

  it('tests a connection against the dataset list, never a billed fetch', async () => {
    const client = new StubClient()
    const plugin = createDatabentoPlugin({
      client,
      apiKeyProvider: async () => undefined,
      nowMs: () => NOW,
    })
    const missing = await plugin.testConnection?.({})
    expect(missing?.ok).toBe(false)
    const connected = await plugin.testConnection?.({ apiKey: 'db-test-key' })
    expect(connected?.ok).toBe(true)
    if (connected?.ok) {
      expect(connected.value).toContain('CME Globex dataset is available')
    }
    expect(client.datasetKeys).toEqual(['db-test-key'])
    expect(client.rangeRequests).toEqual([])
  })

  it('reports a key that cannot see the futures dataset', async () => {
    const client = new StubClient()
    client.datasets = ok(['XNAS.ITCH'])
    const plugin = createDatabentoPlugin({
      client,
      apiKeyProvider: async () => undefined,
      nowMs: () => NOW,
    })
    const result = await plugin.testConnection?.({ apiKey: 'db-test-key' })
    expect(result?.ok).toBe(false)
    if (result !== undefined && !result.ok) {
      expect(result.error.message).toContain('cannot see the CME Globex dataset')
    }
  })

  it('surfaces an invalid key as the probe failure', async () => {
    const client = new StubClient()
    client.datasets = err(new Error('Databento rejected the API key. Check that the key.'))
    const plugin = createDatabentoPlugin({
      client,
      apiKeyProvider: async () => undefined,
      nowMs: () => NOW,
    })
    const result = await plugin.testConnection?.({ apiKey: 'db-wrong' })
    expect(result?.ok).toBe(false)
    if (result !== undefined && !result.ok) {
      expect(result.error.message).toContain('rejected the API key')
    }
  })
})
