import { type ComputedRef, type Ref } from 'vue'
import {
  type DateFormatId,
  type HighLowMode,
  type LastValueMode,
  type TimeFormatId,
} from '../utils/chart/chart-scale.js'
import type { ScaleSettings } from '../components/candle-chart.vue'

export interface ScaleSheet {
  readonly scaleModes: ComputedRef<readonly { id: ScaleSettings['mode']; label: string }[]>
  readonly scaleSettings: ComputedRef<ScaleSettings>
  readonly updateScale: (patch: Partial<ScaleSettings>) => void
  readonly scaleSheetOpen: Ref<boolean>
  readonly onOpenScaleSheet: () => void
  readonly lastValueOptions: ComputedRef<readonly { id: LastValueMode; label: string }[]>
  readonly highLowOptions: ComputedRef<readonly { id: HighLowMode; label: string }[]>
  readonly dateFormatOptions: readonly { id: DateFormatId; label: string }[]
  readonly timeFormatOptions: ComputedRef<readonly { id: TimeFormatId; label: string }[]>
  readonly onSheetSide: (event: Event) => void
  readonly onSheetLastValue: (event: Event) => void
  readonly onSheetHighLow: (event: Event) => void
  readonly onSheetDateFormat: (event: Event) => void
  readonly onSheetTimeFormat: (event: Event) => void
  readonly onSheetCountdown: (event: Event) => void
  readonly onSheetWeekday: (event: Event) => void
}
