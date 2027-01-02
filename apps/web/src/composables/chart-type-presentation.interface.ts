import { type Component } from 'vue'

export interface ChartTypePresentation {
  readonly icon: Component
  readonly labelKey: 'chart.pane.candles' | 'chart.pane.heikinAshi' | 'chart.pane.renko'
}
