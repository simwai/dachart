import { computed, ref, type Component, type ComputedRef, type Ref } from "vue"

import { PhChartBar, PhChartLineUp, PhSquaresFour } from "@phosphor-icons/vue"

import { timeframeMenuEntries } from "../../shared/candle.js"
import { type TimeframeMenuEntry } from "../../shared/timeframe-menu-entry.js"
import { CHART_TYPES, type ChartType, type PaneState } from "../../shared/layout.js"

export interface ChartTypePresentation {
  readonly icon: Component
  readonly labelKey: "chart.pane.candles" | "chart.pane.heikinAshi" | "chart.pane.renko"
}

export interface ChartTypeOption extends ChartTypePresentation {
  readonly type: ChartType
}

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

export function usePaneMenus(options: {
  pane: () => PaneState
  onChartType: (type: ChartType) => void
  onReplayToggle: () => void
  onScreenshot: () => Promise<void>
  onToggleFullscreen: () => void
}): PaneMenus {
  const pane = options.pane
  const onToggleFullscreen = options.onToggleFullscreen

  const timeframeMenuOpen = ref(false)
  // The one-line answer shown when a timeframe the pane's source does
  // not serve is picked: the pick must never be a silent no-op, so the
  // menu keeps the entry and the pane explains why nothing switched.
  const timeframeNotice = ref<string | undefined>(undefined)

  // The menu lists the whole timeframe ladder in ascending order,
  // including any entry this source cannot serve. An unserved entry
  // stays in its sorted place instead of trailing the menu (the old
  // layout appended a stock pane's 4h below 1d).
  const menuEntries = computed(() => timeframeMenuEntries(pane().source))
  const timeframeMenuAnchor = ref<{ x: number; y: number }>({ x: 0, y: 0 })

  // The menu overlay is fixed-positioned at the component root (the
  // axis menu's pattern), so it anchors to the button's viewport rect
  // rather than to wherever the header happens to sit in the layout.
  function onTimeframeToggle(event: MouseEvent): void {
    if (timeframeMenuOpen.value) {
      timeframeMenuOpen.value = false
      return
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    timeframeMenuAnchor.value = { x: rect.left, y: rect.bottom }
    timeframeMenuOpen.value = true
  }

  // Chart type is a single-choice value, so the header carries one
  // dropdown naming the active type rather than one toggle button per
  // type. The option list derives from the layout schema (CHART_TYPES);
  // a new series type only needs its presentation entry here.
  const CHART_TYPE_PRESENTATION: Record<
    ChartType,
    {
      icon: Component
      labelKey: "chart.pane.candles" | "chart.pane.heikinAshi" | "chart.pane.renko"
    }
  > = {
    candles: { icon: PhChartBar, labelKey: "chart.pane.candles" },
    "heikin-ashi": { icon: PhChartLineUp, labelKey: "chart.pane.heikinAshi" },
    renko: { icon: PhSquaresFour, labelKey: "chart.pane.renko" },
  }
  const chartTypeOptions = CHART_TYPES.map((type) => ({ type, ...CHART_TYPE_PRESENTATION[type] }))
  const activeChartType = computed(() => CHART_TYPE_PRESENTATION[pane().chartType])

  const chartTypeMenuOpen = ref(false)
  const chartTypeMenuAnchor = ref<{ x: number; y: number }>({ x: 0, y: 0 })

  function onChartTypeToggle(event: MouseEvent): void {
    if (chartTypeMenuOpen.value) {
      chartTypeMenuOpen.value = false
      return
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    chartTypeMenuAnchor.value = { x: rect.left, y: rect.bottom }
    chartTypeMenuOpen.value = true
  }

  function onChartTypeSelect(type: ChartType): void {
    chartTypeMenuOpen.value = false
    options.onChartType(type)
  }

  const overflowMenuOpen = ref(false)
  const overflowMenuAnchor = ref<{ x: number; y: number }>({ x: 0, y: 0 })

  // The phone header's overflow: the chart-type pair, bar replay,
  // fullscreen and the chart-image save live here so the strip itself
  // stays one row (Variant B) with as few controls as possible.
  // Anchored like the timeframe menu, but to the button's right edge --
  // the menu opens leftwards from the strip's last control.
  const OVERFLOW_MENU_WIDTH_PX = 208

  function onOverflowToggle(event: MouseEvent): void {
    if (overflowMenuOpen.value) {
      overflowMenuOpen.value = false
      return
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    overflowMenuAnchor.value = {
      x: Math.max(8, rect.right - OVERFLOW_MENU_WIDTH_PX),
      y: rect.bottom,
    }
    overflowMenuOpen.value = true
  }

  function onOverflowChartType(type: ChartType): void {
    overflowMenuOpen.value = false
    options.onChartType(type)
  }

  function onOverflowReplay(): void {
    overflowMenuOpen.value = false
    options.onReplayToggle()
  }

  function onOverflowFullscreen(): void {
    overflowMenuOpen.value = false
    onToggleFullscreen()
  }

  function onOverflowScreenshot(): void {
    overflowMenuOpen.value = false
    void options.onScreenshot()
  }
  return {
    timeframeMenuOpen,
    timeframeNotice,
    timeframeMenuEntries: menuEntries,
    timeframeMenuAnchor,
    onTimeframeToggle,
    chartTypeOptions,
    activeChartType,
    chartTypeMenuOpen,
    chartTypeMenuAnchor,
    onChartTypeToggle,
    onChartTypeSelect,
    overflowMenuOpen,
    overflowMenuAnchor,
    onOverflowToggle,
    onOverflowChartType,
    onOverflowReplay,
    onOverflowFullscreen,
    onOverflowScreenshot,
  }
}
