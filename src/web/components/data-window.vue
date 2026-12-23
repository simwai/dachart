<script setup lang="ts">
// The data window: OHLC + change of the bar under the crosshair (or the
// last bar when nothing is hovered), in displayed-series values -- with
// Heikin Ashi active these are the HA values, as on TradingView.

import { computed } from "vue";

import type { HoverBar } from "./candle-chart.vue";

interface Props {
  bar: HoverBar | undefined;
}

const props = defineProps<Props>();

const _changePct = computed(() => {
  const bar = props.bar;
  if (!bar || bar.open === 0) {
    return undefined;
  }
  return ((bar.close - bar.open) / bar.open) * 100;
});

const _directionClass = computed(() => {
  const bar = props.bar;
  if (!bar) {
    return "text-muted";
  }
  return bar.close >= bar.open ? "text-long" : "text-short";
});

function formatPrice(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: value < 10 ? 4 : 2,
  });
}

function formatTime(timeMs: number): string {
  return new Date(timeMs).toISOString().replace("T", " ").slice(0, 16);
}
</script>

<template>
  <div
    class="numeric flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs text-muted"
    data-testid="data-window"
  >
    <template v-if="props.bar">
      <span>{{ formatTime(props.bar.timeMs) }} UTC</span>
      <span
        >O <span class="text-fg">{{ formatPrice(props.bar.open) }}</span></span
      >
      <span
        >H <span class="text-fg">{{ formatPrice(props.bar.high) }}</span></span
      >
      <span
        >L <span class="text-fg">{{ formatPrice(props.bar.low) }}</span></span
      >
      <span
        >C <span class="text-fg">{{ formatPrice(props.bar.close) }}</span></span
      >
      <span v-if="_changePct !== undefined" :class="_directionClass">
        {{ _changePct >= 0 ? "+" : "" }}{{ _changePct.toFixed(2) }}%
      </span>
    </template>
    <span v-else>No data</span>
  </div>
</template>
