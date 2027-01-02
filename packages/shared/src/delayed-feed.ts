import { type CandleSource } from './candle-schemas.js'

/**
 * Whether a symbol's feed is exchange-delayed rather than live.
 * Yahoo's CME futures are delayed by roughly ten minutes under the
 * exchange's licensing terms for free data; the delay is a property
 * of the feed, so the chart must say so instead of letting the last
 * bar read as live. Yahoo names its continuous futures with an "=F"
 * suffix ("ES=F"); its equities and ETFs are not delayed this way.
 */
export function isDelayedFeed(source: CandleSource, symbolId: string): boolean {
  return source === 'yahoo' && symbolId.endsWith('=F')
}
