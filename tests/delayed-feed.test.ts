import { describe, expect, it } from 'vitest'

import { isDelayedFeed } from '../packages/shared/src/delayed-feed.js'

describe('isDelayedFeed', () => {
  it('marks Yahoo continuous futures as delayed', () => {
    expect(isDelayedFeed('yahoo', 'ES=F')).toBe(true)
    expect(isDelayedFeed('yahoo', 'NQ=F')).toBe(true)
    expect(isDelayedFeed('yahoo', 'GC=F')).toBe(true)
  })

  it('leaves Yahoo equities and ETFs live', () => {
    expect(isDelayedFeed('yahoo', 'AAPL')).toBe(false)
    expect(isDelayedFeed('yahoo', 'SPY')).toBe(false)
  })

  it('leaves every other source live, whatever the symbol looks like', () => {
    expect(isDelayedFeed('bybit', 'ES=F')).toBe(false)
    expect(isDelayedFeed('binance', 'BTC/USDT')).toBe(false)
  })
})
