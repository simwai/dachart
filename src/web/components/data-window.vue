<script setup lang="ts">
import { computed } from "vue"
import { useI18n } from "vue-i18n"

import { formatNumber } from "../i18n"
import { formatIsoMinute } from "../time-format"
import type { HoverBar } from "./candle-chart.vue"

interface Props {
  bar: HoverBar | undefined
}

const props = defineProps<Props>()

const { t } = useI18n()

const _changePct = computed(() => {
  const bar = props.bar
  if (!bar || bar.open === 0) {
    return undefined
  }
  return ((bar.close - bar.open) / bar.open) * 100
})

const _directionClass = computed(() => {
  const bar = props.bar
  if (!bar) {
    return "text-muted"
  }
  return bar.close >= bar.open ? "text-long" : "text-short"
})

function formatPrice(value: number): string {
  return formatNumber(value, {
    minimumFractionDigits: 2,
    maximumFractionDigits: value < 10 ? 4 : 2,
  })
}
</script>

<template>
  <div
    class="data-window numeric flex flex-nowrap items-baseline gap-x-3 text-label text-muted"
    data-testid="data-window"
  >
    <template v-if="props.bar">
      <span class="shrink-0">{{ formatIsoMinute(props.bar.timeMs) }} UTC</span>
      <span class="shrink-0"
        >O <span class="text-fg">{{ formatPrice(props.bar.open) }}</span></span
      >
      <span class="shrink-0"
        >H <span class="text-fg">{{ formatPrice(props.bar.high) }}</span></span
      >
      <span class="shrink-0"
        >L <span class="text-fg">{{ formatPrice(props.bar.low) }}</span></span
      >
      <span class="shrink-0"
        >C <span class="text-fg">{{ formatPrice(props.bar.close) }}</span></span
      >
      <span v-if="_changePct !== undefined" class="shrink-0" :class="_directionClass">
        {{ _changePct >= 0 ? "+" : "" }}{{ _changePct.toFixed(2) }}%
      </span>
    </template>
    <span v-else>{{ t("chart.dataWindow.noData") }}</span>
  </div>
</template>

<style scoped>
/* One line, always: the readout shares the legends' blend-out
   model, so on a narrow pane the box clips what does not fit
   instead of wrapping into the chart or sliding under the axis. */
.data-window {
  white-space: nowrap;
  overflow: hidden;
}

@media (max-width: 560px) {
  .data-window {
    gap: 0.5rem;
    font-size: var(--text-caption);
  }

  .data-window > span:first-child {
    display: none;
  }
}
</style>
