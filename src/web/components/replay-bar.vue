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
  <section
    v-if="replay.mode !== 'off'"
    class="replay-bar flex min-w-0 flex-wrap items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1"
    data-testid="replay-bar"
    :aria-label="t('tools.replay.aria')"
  >
    <template v-if="replay.picking">
      <span class="text-[13px] text-muted" data-testid="replay-pick-hint">{{ _pickHint }}</span>
      <span class="flex-1" />
      <AppButton
        :icon="PhX"
        :label="t('common.cancel')"
        variant="ghost"
        testid="replay-pick-cancel"
        @click="replay.cancelPick()"
      />
    </template>
    <template v-else>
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
        class="h-8 rounded-md border border-border bg-surface-muted px-1.5 py-0 text-[13px] text-fg"
        @change="onSpeed"
      >
        <option v-for="option in REPLAY_SPEEDS" :key="option.label" :value="option.barsPerSecond">
          {{ option.label }}
        </option>
      </select>
      <span class="numeric min-w-0 truncate text-[13px] text-muted" data-testid="replay-readout">
        {{ _readout }}
      </span>
      <span class="flex-1" />
      <AppButton
        :icon="PhX"
        :label="t('tools.replay.exit')"
        variant="ghost"
        testid="replay-exit"
        @click="replay.exit()"
      />
    </template>
  </section>
</template>
