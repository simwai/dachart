<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { formatNumber } from '../i18n'
import { formatIsoMinute } from '../utils/format/time-format'
import type { HoverBar } from './candle-chart.vue'

interface Props {
  bar: HoverBar | undefined
  // The series' first-load state: while a fetch is unsettled the
  // readout says so, and "No data" is reserved for a fetch that
  // settled empty or failed.
  loadState?: 'idle' | 'loading' | 'loaded' | 'empty' | 'failed'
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
    return 'text-muted'
  }
  return bar.close >= bar.open ? 'text-long' : 'text-short'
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
        {{ _changePct >= 0 ? '+' : '' }}{{ _changePct.toFixed(2) }}%
      </span>
    </template>
    <span
      v-else-if="
        props.loadState === undefined || props.loadState === 'idle' || props.loadState === 'loading'
      "
      class="flex items-center gap-1.5"
      role="status"
    >
      <span class="data-window-spinner" aria-hidden="true" />
      {{ t('common.loading') }}
    </span>
    <span v-else>{{ t('chart.dataWindow.noData') }}</span>
  </div>
</template>

<style scoped>
/* One line, always: the readout shares the legends' blend-out
   model, so on a narrow pane what does not fit fades at the box's
   right edge instead of ending mid-digit against the axis, and
   the box never wraps into the chart or slides under the axis. */
.data-window {
  white-space: nowrap;
  overflow: hidden;
  mask-image: linear-gradient(to right, black calc(100% - 12px), transparent);
}

.data-window-spinner {
  width: 0.7rem;
  height: 0.7rem;
  flex: none;
  border-radius: 9999px;
  border: 2px solid currentColor;
  border-top-color: transparent;
  opacity: 0.7;
  animation: data-window-spin 0.8s linear infinite;
}

@keyframes data-window-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .data-window-spinner {
    animation: none;
  }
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
