import type { Candle } from './candle.js'

export interface ClosedPair {
  readonly previous: Candle
  readonly latest: Candle
}
