import { timeframeMenuEntries } from '@dachart/shared/candle-helpers.js'
import { type ChartType } from '@dachart/shared/layout.js'
import { type TimeframeMenuEntry } from '@dachart/shared/timeframe-menu-entry.js'
import { type ChartTypeOption } from './chart-type-option.js'
import { type ChartTypePresentation } from './chart-type-presentation.js'
import { type Ref, type ComputedRef } from 'vue'

export interface PaneMenus {
  readonly timeframeMenuOpen: Ref<boolean>
  readonly timeframeNotice: Ref<string | undefined>
  readonly timeframeMenuEntries: ComputedRef<readonly TimeframeMenuEntry[]>
  readonly timeframeMenuAnchor: Ref<{ x: number; y: number }>
  readonly onTimeframeToggle: (event: MouseEvent) => void
  readonly chartTypeOptions: readonly ChartTypeOption[]
  readonly activeChartType: ComputedRef<ChartTypePresentation>
  readonly chartTypeMenuOpen: Ref<boolean>
  readonly chartTypeMenuAnchor: Ref<{ x: number; y: number }>
  readonly onChartTypeToggle: (event: MouseEvent) => void
  readonly onChartTypeSelect: (type: ChartType) => void
  readonly overflowMenuOpen: Ref<boolean>
  readonly overflowMenuAnchor: Ref<{ x: number; y: number }>
  readonly onOverflowToggle: (event: MouseEvent) => void
  readonly onOverflowChartType: (type: ChartType) => void
  readonly onOverflowReplay: () => void
  readonly onOverflowFullscreen: () => void
  readonly onOverflowScreenshot: () => void
}
