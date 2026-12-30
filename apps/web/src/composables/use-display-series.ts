import { computed, ref, watch, type ComputedRef, type Ref } from "vue"

import type { Candle } from "@dachart/shared/candle.js"
import type { PaneState } from "@dachart/shared/layout.js"
import { useMarketStore, type SeriesLoadState } from "../stores/market-store.js"
import { useReplayStore } from "../stores/replay-store.js"
import type { HoverBar } from "../components/candle-chart.vue"
import { truncateCandles } from "../pine/replay.js"
import { toHeikinAshi } from "@dachart/shared/heikin-ashi.js"
import { buildRenkoBricks, defaultRenkoBoxSize } from "@dachart/shared/renko.js"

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

export function useDisplaySeries(options: {
  pane: () => PaneState
  hover: Ref<HoverBar | undefined>
}): DisplaySeries {
  const market = useMarketStore()
  const replay = useReplayStore()
  const pane = options.pane
  const hover = options.hover

  // Replay ends the series at the shared cutoff: every pane shows
  // only its bars at or before it, aligned by time across symbols and
  // timeframes, and no bar past it exists for the chart or the studies.
  const raw = computed(() => {
    const series = market.seriesFor(pane())
    const cutoff = replay.cutoffMs
    return replay.active && cutoff !== undefined ? truncateCandles(series, cutoff) : series
  })
  const rawLive = computed(() => market.liveFor(pane()))

  // Renko bricks build from the finest series (1m) whatever timeframe
  // the pane itself shows; stock panes have no finer Yahoo series, so
  // they build from their own bars. Display only (D3/D4): studies,
  // tester and alerts keep the raw series regardless.
  const renkoBase = computed<readonly Candle[]>(() => {
    if (pane().chartType !== "renko") {
      return []
    }
    if (pane().source === "yahoo" || pane().timeframe === "1m") {
      return raw.value
    }
    const finest = market.seriesFor({ ...pane(), timeframe: "1m" })
    const cutoff = replay.cutoffMs
    return replay.active && cutoff !== undefined ? truncateCandles(finest, cutoff) : finest
  })

  const renkoLive = computed<Candle | undefined>(() => {
    if (pane().chartType !== "renko" || replay.active) {
      return undefined
    }
    if (pane().source === "yahoo" || pane().timeframe === "1m") {
      return rawLive.value
    }
    return market.liveFor({ ...pane(), timeframe: "1m" })
  })

  const renkoBox = computed(() => {
    const last = renkoBase.value[renkoBase.value.length - 1]
    return pane().renkoBoxSize ?? (last ? defaultRenkoBoxSize(last.close) : 1)
  })

  // The box input edits a local draft: the pane re-renders on every
  // live tick, so binding the input straight to the computed box would
  // clobber the typed value before its change event ever fires. The
  // draft syncs from the computed box only while nobody is editing.
  const renkoBoxDraft = ref("")
  const renkoBoxFocused = ref(false)
  watch(
    renkoBox,
    (value) => {
      if (!renkoBoxFocused.value) {
        renkoBoxDraft.value = String(value)
      }
    },
    { immediate: true },
  )

  const display = computed<readonly Candle[]>(() => {
    if (pane().chartType === "renko") {
      const live = renkoLive.value
      const source = live ? [...renkoBase.value, live] : renkoBase.value
      return buildRenkoBricks(source, renkoBox.value)
    }
    return pane().chartType === "heikin-ashi" ? toHeikinAshi(raw.value) : raw.value
  })

  const displayLive = computed<Candle | undefined>(() => {
    // Live ticks keep arriving during replay, but the replay bar is
    // the present: a forming bar past the cutoff must not appear.
    if (replay.active) {
      return undefined
    }
    // Renko has no separate live bar: the forming brick is the last
    // brick of the recomputed series itself.
    if (pane().chartType === "renko") {
      return undefined
    }
    const live = rawLive.value
    if (!live) {
      return undefined
    }
    if (pane().chartType !== "heikin-ashi") {
      return live
    }
    // The HA live bar is the HA transform of the raw series plus the live bar.
    const combined = toHeikinAshi([...raw.value, live])
    return combined[combined.length - 1]
  })

  // The load state of the series this pane displays: a Renko pane on a
  // coarser timeframe waits on its 1m base series, every other pane on
  // its own. Until that fetch settles, the stage shows a loading state,
  // never an empty market.
  const seriesLoadState = computed(() => {
    if (pane().chartType === "renko" && pane().timeframe !== "1m" && pane().source !== "yahoo") {
      return market.loadStateFor({ ...pane(), timeframe: "1m" })
    }
    return market.loadStateFor(pane())
  })

  const windowBar = computed<HoverBar | undefined>(() => {
    if (hover.value) {
      return hover.value
    }
    const last = displayLive.value ?? display.value[display.value.length - 1]
    if (!last) {
      return undefined
    }
    return {
      timeMs: last.timeMs,
      open: last.open,
      high: last.high,
      low: last.low,
      close: last.close,
    }
  })
  return {
    raw,
    rawLive,
    renkoBox,
    renkoBoxDraft,
    renkoBoxFocused,
    display,
    displayLive,
    seriesLoadState,
    windowBar,
  }
}
