import { type UTCTimestamp } from 'lightweight-charts'

export interface ValuePoint {
  readonly time: UTCTimestamp
  readonly value?: number
  readonly color?: string
  readonly ohlc?: { open: number; high: number; low: number; close: number }
}
