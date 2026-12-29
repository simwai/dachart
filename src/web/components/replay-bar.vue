<script setup lang="ts">
import { PhPause, PhPlay, PhSkipBack, PhSkipForward, PhX } from "@phosphor-icons/vue"
import { computed } from "vue"
import { useI18n } from "vue-i18n"

import { formatFullDate, formatTimeLabel, resolveScaleSettings } from "../chart-scale"
import { barIndexAtOrBefore, barsAfterCutoff, REPLAY_SPEEDS } from "../pine/replay"
import { useLayoutStore } from "../stores/layout-store"
import { useMarketStore } from "../stores/market-store"
import { useReplayStore } from "../stores/replay-store"
import AppButton from "./app-button.vue"

interface Props {
  /** Width of the anchor pane's price axis. The bar centres on the
   * plot area left of the axis instead of the whole stage, so it
   * never sits on the axis labels. */
  plotRightPx?: number
}

const props = withDefaults(defineProps<Props>(), { plotRightPx: 0 })

const { t } = useI18n()

const layout = useLayoutStore()
const market = useMarketStore()
const replay = useReplayStore()

const _anchorPane = computed(() => layout.panes[replay.paneIndex])

const _anchorTimes = computed(() => {
  const pane = _anchorPane.value
  return pane ? market.seriesFor(pane).map((candle) => candle.timeMs) : []
})

// The readout speaks about the anchor pane's bars: the current
// replay bar's open time in the pane's own axis format, and how many
// of its bars the cutoff still hides.
const _readout = computed(() => {
  const pane = _anchorPane.value
  const cutoff = replay.cutoffMs
  if (!pane || cutoff === undefined || replay.mode !== "active") {
    return ""
  }
  const times = _anchorTimes.value
  const index = barIndexAtOrBefore(times, cutoff)
  const current = times[index]
  if (current === undefined) {
    return ""
  }
  const settings = resolveScaleSettings(pane.scale)
  const date = new Date(current)
  const when = `${formatFullDate(date, settings.dateFormat, false, settings.timeZone)} ${formatTimeLabel(date, settings.timeFormat, false, settings.timeZone)}`
  const remaining = barsAfterCutoff(times, cutoff)
  return `${when} · ${t("tools.replay.barsLeft", { count: remaining }, { plural: remaining })}`
})

const _pickHint = computed(() => {
  const pane = _anchorPane.value
  return pane
    ? t("tools.replay.pickHintSymbol", { symbol: pane.symbolId })
    : t("tools.replay.pickHint")
})

function onSpeed(event: Event): void {
  const value = Number((event.target as HTMLSelectElement).value)
  if (Number.isFinite(value) && value > 0) {
    replay.setSpeed(value)
  }
}
</script>

<template>
  <!-- The bar floats over the anchor pane's chart stage (the pane
       renders it there): it reserves no layout space, so the tester
       and the page geometry are the same with the replay on or off.
       Centred on the stage's top edge, clear of the pane header
       above the stage and of the legend, which the pane slides
       below the bar while it is up. -->
  <section
    v-if="replay.mode !== 'off'"
    class="replay-bar absolute top-1 left-1/2 z-30 flex max-w-[calc(100%-0.5rem)] -translate-x-1/2 items-center"
    :style="
      props.plotRightPx > 0
        ? {
            left: `calc((100% - ${props.plotRightPx}px) / 2)`,
            maxWidth: `calc(100% - ${props.plotRightPx}px - 0.5rem)`,
          }
        : undefined
    "
    data-testid="replay-bar"
    :aria-label="t('tools.replay.aria')"
  >
    <div
      v-if="replay.picking"
      class="flex items-center gap-1 rounded-full border border-border bg-surface/95 py-0.5 pr-0.5 pl-2.5 shadow-lg"
    >
      <span
        class="truncate text-[12px] whitespace-nowrap text-muted"
        data-testid="replay-pick-hint"
        >{{ _pickHint }}</span
      >
      <button
        type="button"
        class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-muted hover:text-fg"
        :title="t('common.cancel')"
        :aria-label="t('common.cancel')"
        data-testid="replay-pick-cancel"
        @click="replay.cancelPick()"
      >
        <PhX :size="12" aria-hidden="true" />
      </button>
    </div>
    <div
      v-else
      class="flex min-w-0 items-center gap-0.5 rounded-md border border-border bg-surface/95 px-1 py-0.5 shadow-lg"
    >
      <AppButton
        :icon="PhSkipBack"
        :tooltip="t('tools.replay.previousBar')"
        variant="ghost"
        :disabled="!replay.canStepBack"
        testid="replay-step-back"
        @click="replay.stepBack()"
      />
      <AppButton
        :icon="replay.playing ? PhPause : PhPlay"
        :tooltip="replay.playing ? t('tools.replay.pause') : t('tools.replay.play')"
        variant="ghost"
        :disabled="!replay.playing && !replay.canStepForward"
        testid="replay-play-toggle"
        @click="replay.togglePlay()"
      />
      <AppButton
        :icon="PhSkipForward"
        :tooltip="t('tools.replay.nextBar')"
        variant="ghost"
        :disabled="!replay.canStepForward"
        testid="replay-step-forward"
        @click="replay.stepForward()"
      />
      <select
        :value="replay.speed"
        data-testid="replay-speed"
        :aria-label="t('tools.replay.speed')"
        class="h-7 shrink-0 rounded-md border border-border bg-surface-muted px-1.5 py-0 text-[12px] text-fg"
        @change="onSpeed"
      >
        <option v-for="option in REPLAY_SPEEDS" :key="option.label" :value="option.barsPerSecond">
          {{ option.label }}
        </option>
      </select>
      <span
        class="numeric min-w-0 flex-1 truncate px-1 text-[12px] whitespace-nowrap text-muted"
        data-testid="replay-readout"
      >
        {{ _readout }}
      </span>
      <AppButton
        :icon="PhX"
        :tooltip="t('tools.replay.exit')"
        variant="ghost"
        testid="replay-exit"
        @click="replay.exit()"
      />
    </div>
  </section>
</template>

<style scoped>
/* The bar shares the chart's top edge with the legend, so its
   controls sit at the compact step of the button scale: AppButton's
   44px phone floor would make the strip taller than the space the
   legend vacates for it. Same scoped-override mechanism as the
   pane header and the compact editor header. */
.replay-bar :deep(.app-button) {
  height: 28px;
  min-height: 28px;
  min-width: 28px;
  padding: 0 0.25rem;
}
</style>
