import type { Candle } from './candle.interface.js'

export interface ClosedPair {
  readonly previous: Candle
  readonly latest: Candle
}
