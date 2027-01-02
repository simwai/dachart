import { type ComputedRef, type Ref } from 'vue'

import type { Candle } from '@dachart/shared/candle.interface.js'

import { type SeriesLoadState } from '../stores/series-load-state.type.js'

import type { HoverBar } from '../components/candle-chart.vue'

export interface DisplaySeries {
  readonly raw: ComputedRef<readonly Candle[]>
  readonly rawLive: ComputedRef<Candle | undefined>
  readonly renkoBox: ComputedRef<number>
  readonly renkoBoxDraft: Ref<string>
  readonly renkoBoxFocused: Ref<boolean>
  readonly display: ComputedRef<readonly Candle[]>
  readonly displayLive: ComputedRef<Candle | undefined>
  readonly seriesLoadState: ComputedRef<SeriesLoadState>
  readonly windowBar: ComputedRef<HoverBar | undefined>
}
