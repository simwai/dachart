import { type PineCandle } from "../../shared/pine-candle.js"
import { type PineInputValue } from "../../shared/pine.js"
import { type WfoConfig } from "../../shared/wfo.js"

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
