import { type StockScoreInputs } from '@dachart/shared/stock-score-inputs.interface.js'
import { type Result } from 'super-result'

export interface StockScoreSource {
  fetchScoreInputs(symbolId: string): Promise<Result<StockScoreInputs, Error>>
}
