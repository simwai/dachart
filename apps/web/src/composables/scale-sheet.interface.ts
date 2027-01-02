import { type ComputedRef, type Ref } from 'vue'
import { type DateFormatId } from '../utils/chart/date-format-id.type.js'
import { type HighLowMode } from '../utils/chart/high-low-mode.type.js'
import { type LastValueMode } from '../utils/chart/last-value-mode.type.js'
import { type TimeFormatId } from '../utils/chart/time-format-id.type.js'
import { type ScaleSettings } from '../components/scale-settings.type'

export interface ScaleSheet {
  readonly scaleModes: ComputedRef<ReadonlyArray<{ id: ScaleSettings['mode']; label: string }>>
  readonly scaleSettings: ComputedRef<ScaleSettings>
  readonly updateScale: (patch: Partial<ScaleSettings>) => void
  readonly scaleSheetOpen: Ref<boolean>
  readonly onOpenScaleSheet: () => void
  readonly lastValueOptions: ComputedRef<ReadonlyArray<{ id: LastValueMode; label: string }>>
  readonly highLowOptions: ComputedRef<ReadonlyArray<{ id: HighLowMode; label: string }>>
  readonly dateFormatOptions: ReadonlyArray<{ id: DateFormatId; label: string }>
  readonly timeFormatOptions: ComputedRef<ReadonlyArray<{ id: TimeFormatId; label: string }>>
  readonly onSheetSide: (event: Event) => void
  readonly onSheetLastValue: (event: Event) => void
  readonly onSheetHighLow: (event: Event) => void
  readonly onSheetDateFormat: (event: Event) => void
  readonly onSheetTimeFormat: (event: Event) => void
  readonly onSheetCountdown: (event: Event) => void
  readonly onSheetWeekday: (event: Event) => void
}
