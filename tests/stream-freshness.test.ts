import { describe, expect, it } from 'vitest'

import {
  TICK_FRESHNESS_MS,
  TICK_RECORD_MIN_INTERVAL_MS,
  recordTickAt,
  symbolStreamStatus,
} from '../apps/web/src/utils/market/stream-freshness.js'

const BTC_KEY = 'BTCUSDT|4h'
const ETH_KEY = 'ETHUSDT|4h'
const NOW = 1_700_000_000_000

describe('recordTickAt', () => {
  it('records the first tick for a key', () => {
    const next = recordTickAt(new Map(), BTC_KEY, NOW)
    expect(next.get(BTC_KEY)).toBe(NOW)
  })

  it('marks only the ticking symbol, never a second one', () => {
    const next = recordTickAt(new Map(), BTC_KEY, NOW)
    expect(next.get(ETH_KEY)).toBeUndefined()
    expect(symbolStreamStatus('live', next.get(BTC_KEY), NOW)).toBe('live')
    expect(symbolStreamStatus('live', next.get(ETH_KEY), NOW)).toBe('stale')
  })

  it('keeps an existing entry for another symbol untouched', () => {
    const start = recordTickAt(new Map(), ETH_KEY, NOW - 5_000)
    const next = recordTickAt(start, BTC_KEY, NOW)
    expect(next.get(ETH_KEY)).toBe(NOW - 5_000)
    expect(next.get(BTC_KEY)).toBe(NOW)
  })

  it('throttles repeat writes for the same symbol inside one second', () => {
    const start = recordTickAt(new Map(), BTC_KEY, NOW)
    const throttled = recordTickAt(start, BTC_KEY, NOW + TICK_RECORD_MIN_INTERVAL_MS - 1)
    expect(throttled).toBe(start)
    const written = recordTickAt(start, BTC_KEY, NOW + TICK_RECORD_MIN_INTERVAL_MS)
    expect(written).not.toBe(start)
    expect(written.get(BTC_KEY)).toBe(NOW + TICK_RECORD_MIN_INTERVAL_MS)
  })
})

describe('symbolStreamStatus', () => {
  it('is live for a fresh tick while the stream is live', () => {
    expect(symbolStreamStatus('live', NOW - 2_000, NOW)).toBe('live')
    expect(symbolStreamStatus('live', NOW - TICK_FRESHNESS_MS, NOW)).toBe('live')
  })

  it('greys a stale symbol while the socket stays live', () => {
    expect(symbolStreamStatus('live', NOW - TICK_FRESHNESS_MS - 1, NOW)).toBe('stale')
    expect(symbolStreamStatus('live', NOW - 60_000, NOW)).toBe('stale')
  })

  it('greys a symbol that never ticked', () => {
    expect(symbolStreamStatus('live', undefined, NOW)).toBe('stale')
  })

  it('defers to the stream state until the stream itself is live', () => {
    expect(symbolStreamStatus('connecting', NOW, NOW)).toBe('stream')
    expect(symbolStreamStatus('closed', NOW, NOW)).toBe('stream')
    expect(symbolStreamStatus('idle', undefined, NOW)).toBe('stream')
  })

  it('tolerates a tick timestamped ahead of the clock', () => {
    expect(symbolStreamStatus('live', NOW + 500, NOW)).toBe('live')
  })
})
