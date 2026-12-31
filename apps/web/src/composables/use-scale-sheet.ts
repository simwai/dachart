import { computed, ref, type ComputedRef, type Ref } from "vue"
import { useI18n } from "vue-i18n"

import type { PaneState } from "@dachart/shared/layout.js"
import {
  resolveScaleSettings,
  type DateFormatId,
  type HighLowMode,
  type LastValueMode,
  type TimeFormatId,
} from "../chart-scale.js"
import type { ScaleSettings } from "../components/candle-chart.vue"
import { useLayoutStore } from "../stores/layout-store.js"

export interface ScaleSheet {
  readonly scaleModes: ComputedRef<readonly { id: ScaleSettings["mode"]; label: string }[]>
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

export function useScaleSheet(options: {
  pane: () => PaneState
  paneIndex: number
  clearAxisMenu: () => void
}): ScaleSheet {
  const layout = useLayoutStore()
  const { t } = useI18n()
  const pane = options.pane
  const paneIndex = options.paneIndex
  const clearAxisMenu = options.clearAxisMenu

  // Option labels resolve through the translator, so the arrays are
  // computeds: a language switch re-labels the open menus in place.
  const SCALE_MODES = computed(
    () =>
      [
        { id: "regular", label: t("chart.axisMenu.regular") },
        { id: "percentage", label: t("chart.axisMenu.percentage") },
        { id: "indexed", label: t("chart.axisMenu.indexed") },
        { id: "logarithmic", label: t("chart.axisMenu.logarithmic") },
      ] as const,
  )

  const scaleSettings = computed<ScaleSettings>(() => resolveScaleSettings(pane().scale))

  function updateScale(patch: Partial<ScaleSettings>): void {
    layout.updatePane(paneIndex, { scale: { ...pane().scale, ...patch } })
    clearAxisMenu()
  }

  const scaleSheetOpen = ref(false)

  function onOpenScaleSheet(): void {
    clearAxisMenu()
    scaleSheetOpen.value = true
  }

  const lastValueOptions = computed<readonly { id: LastValueMode; label: string }[]>(() => [
    { id: "value-line", label: t("chart.scaleSheet.valueLine") },
    { id: "value", label: t("chart.scaleSheet.valueOnly") },
    { id: "line", label: t("chart.scaleSheet.lineOnly") },
    { id: "hidden", label: t("chart.scaleSheet.hidden") },
  ])

  const highLowOptions = computed<readonly { id: HighLowMode; label: string }[]>(() => [
    { id: "hidden", label: t("chart.scaleSheet.hidden") },
    { id: "line", label: t("chart.scaleSheet.line") },
    { id: "value-line", label: t("chart.scaleSheet.valueLine") },
  ])

  const dateFormatOptions: readonly { id: DateFormatId; label: string }[] = [
    { id: "weekday-slash", label: "Mon 29/09/1997" },
    { id: "text", label: "29 Sep 1997" },
    { id: "iso", label: "1997-09-29" },
    { id: "dot", label: "29.09.1997" },
  ]

  const timeFormatOptions = computed<readonly { id: TimeFormatId; label: string }[]>(() => [
    { id: "24h", label: t("chart.scaleSheet.hour24") },
    { id: "12h", label: t("chart.scaleSheet.hour12") },
  ])

  function onSheetSide(event: Event): void {
    const value = (event.target as HTMLSelectElement).value
    if (value === "left" || value === "right") {
      updateScale({ side: value })
    }
  }

  function onSheetLastValue(event: Event): void {
    const value = (event.target as HTMLSelectElement).value
    const option = lastValueOptions.value.find((entry) => entry.id === value)
    if (option) {
      updateScale({ lastValue: option.id })
    }
  }

  function onSheetHighLow(event: Event): void {
    const value = (event.target as HTMLSelectElement).value
    const option = highLowOptions.value.find((entry) => entry.id === value)
    if (option) {
      updateScale({ highLow: option.id })
    }
  }

  function onSheetDateFormat(event: Event): void {
    const value = (event.target as HTMLSelectElement).value
    const option = dateFormatOptions.find((entry) => entry.id === value)
    if (option) {
      updateScale({ dateFormat: option.id })
    }
  }

  function onSheetTimeFormat(event: Event): void {
    const value = (event.target as HTMLSelectElement).value
    const option = timeFormatOptions.value.find((entry) => entry.id === value)
    if (option) {
      updateScale({ timeFormat: option.id })
    }
  }

  function onSheetCountdown(event: Event): void {
    updateScale({ countdown: (event.target as HTMLInputElement).checked })
  }

  function onSheetWeekday(event: Event): void {
    updateScale({ weekday: (event.target as HTMLInputElement).checked })
  }
  return {
    scaleModes: SCALE_MODES,
    scaleSettings,
    updateScale,
    scaleSheetOpen,
    onOpenScaleSheet,
    lastValueOptions,
    highLowOptions,
    dateFormatOptions,
    timeFormatOptions,
    onSheetSide,
    onSheetLastValue,
    onSheetHighLow,
    onSheetDateFormat,
    onSheetTimeFormat,
    onSheetCountdown,
    onSheetWeekday,
  }
}
