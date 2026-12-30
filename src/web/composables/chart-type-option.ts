import { type ChartType } from "../../shared/layout.js"
import { type ChartTypePresentation } from "./chart-type-presentation.js"

export interface ChartTypeOption extends ChartTypePresentation {
  readonly type: ChartType
}
