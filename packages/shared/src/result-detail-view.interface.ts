import { type ResultSummaryView } from './result-summary-view.interface.js'
import { type EquityUnit, type EquityPoint, type ResultTrade } from './results.js'

export interface ResultDetailView extends ResultSummaryView {
  readonly parameters: Readonly<Record<string, string | number | boolean>>
  readonly equityUnit: EquityUnit
  readonly equityCurve: readonly EquityPoint[]
  readonly trades: readonly ResultTrade[]
}
