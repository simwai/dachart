import { type PineCandle } from '@dachart/shared/pine-candle.interface.js'
import { type PineInputValue } from '@dachart/shared/pine-input-value.type.js'
import { type WfoConfig } from '@dachart/shared/wfo.js'

export interface WfoRunContext {
  readonly source: string
  readonly symbol: string
  /** Pine timeframe spelling ("60", "D", ...). */
  readonly timeframe: string
  /** App timeframe spelling ("1h", "1d", ...), for annualisation. */
  readonly appTimeframe: string
  readonly candles: readonly PineCandle[]
  readonly baseInputs: Readonly<Record<string, PineInputValue>>
  readonly properties: Readonly<Record<string, PineInputValue>>
  readonly config: WfoConfig
  readonly initialCapital: number
  readonly strategyTitle: string
  readonly dataSource: string
  readonly poolSize: number
}
