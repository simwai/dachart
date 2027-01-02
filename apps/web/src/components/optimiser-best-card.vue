<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { type PineEquityPoint } from '@dachart/shared/pine-equity-point.interface.js'
import { type WfoScoredCandidate } from '@dachart/shared/wfo-scored-candidate.interface.js'
import { formatNumber } from '../i18n'

interface Props {
  best: WfoScoredCandidate | undefined
  scoreKind: 'stern' | 'calmar'
  curve: ReadonlyArray<number | null>
  equity: readonly PineEquityPoint[]
  settled: boolean
  running: boolean
  /** The shown winner already stands in the instance's settings
   * (a run's winner is applied live while the run runs, so a
   * settled run needs no apply step). At the apply button's spot
   * the card then offers the next action instead: starting a new
   * optimisation job. A winner that is NOT applied (a stored
   * record opened from the list) keeps the apply button — that
   * path's one genuine manual apply. */
  applied?: boolean
  /** Input id → the input's real title: winning parameters read
   * by their names, never by raw input ids (Simon, 2027-01-02). */
  inputTitles?: Readonly<Record<string, string>>
}

const props = defineProps<Props>()
const emit = defineEmits<{ applyBest: []; newJob: [] }>()
const { t } = useI18n()

function format(value: number, digits = 2): string {
  return formatNumber(value, { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

function formatNullable(value: number | null | undefined, digits = 2): string {
  return value === null || value === undefined
    ? t('tester.wfo.notAvailable')
    : format(value, digits)
}

const _scoreName = computed(() => (props.scoreKind === 'stern' ? 'STERN' : 'Calmar'))

const _sparkPoints = computed(() => {
  const values = props.settled
    ? props.equity.map((point) => point.equity)
    : props.curve.filter((value): value is number => value !== null)
  if (values.length < 2) {
    return ''
  }
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min === 0 ? 1 : max - min
  return values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * 120
      const y = 26 - ((value - min) / span) * 24
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
})

const _variedLabel = computed(() => {
  const varied = props.best?.candidate.varied ?? {}
  return Object.entries(varied)
    .map(([id, value]) => `${props.inputTitles?.[id] ?? id} = ${String(value)}`)
    .join(' · ')
})
</script>

<template>
  <section
    class="flex flex-col gap-1 rounded-md border border-border bg-surface-muted p-2"
    data-testid="optimiser-best-card"
  >
    <h4 class="text-[12px] font-semibold">{{ t('tester.wfo.optimiser.bestTitle') }}</h4>
    <template v-if="best !== undefined && best.score !== undefined">
      <p class="text-[16px] font-semibold text-fg" data-testid="optimiser-best-score">
        {{ _scoreName }}: {{ format(best.score, 1) }}
      </p>
      <dl class="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[12px]">
        <div class="flex justify-between gap-2">
          <dt class="text-muted">{{ t('tester.wfo.metricWinRate') }}</dt>
          <dd>{{ formatNullable(best.metrics?.winRatePct, 1) }}%</dd>
        </div>
        <div class="flex justify-between gap-2">
          <dt class="text-muted">{{ t('tester.wfo.metricDrawdown') }}</dt>
          <dd>{{ formatNullable(best.metrics?.maxDrawdownPct, 1) }}%</dd>
        </div>
        <div class="flex justify-between gap-2">
          <dt class="text-muted">{{ t('tester.wfo.metricProfitFactor') }}</dt>
          <dd>{{ formatNullable(best.metrics?.profitFactor) }}</dd>
        </div>
        <div class="flex justify-between gap-2">
          <dt class="text-muted">{{ t('tester.wfo.metricTrades') }}</dt>
          <dd>{{ best.metrics?.closedTrades ?? best.closedTrades }}</dd>
        </div>
      </dl>
      <p v-if="_variedLabel" class="text-[11px] text-muted">
        {{ t('tester.wfo.optimiser.winningParams') }}: {{ _variedLabel }}
      </p>
      <div v-if="_sparkPoints" class="flex flex-col gap-0.5">
        <svg
          viewBox="0 0 120 28"
          class="h-7 w-full text-accent"
          role="img"
          :aria-label="
            settled
              ? t('tester.wfo.optimiser.equityLabel')
              : t('tester.wfo.optimiser.scoreCurveLabel')
          "
        >
          <polyline :points="_sparkPoints" fill="none" stroke="currentColor" stroke-width="1.5" />
        </svg>
        <span class="text-[11px] text-muted">
          {{
            settled
              ? t('tester.wfo.optimiser.equityLabel')
              : t('tester.wfo.optimiser.scoreCurveLabel')
          }}
        </span>
      </div>
      <button
        v-if="settled && !running && applied"
        type="button"
        class="flex min-h-8 items-center justify-center rounded border border-accent bg-accent px-3 py-1 text-[12px] text-fg outline-none focus:border-accent"
        data-testid="optimiser-new-job"
        @click="emit('newJob')"
      >
        {{ t('tester.wfo.optimiser.newJobButton') }}
      </button>
      <button
        v-else-if="settled && !running"
        type="button"
        class="flex min-h-8 items-center justify-center rounded border border-accent bg-accent px-3 py-1 text-[12px] text-fg outline-none focus:border-accent"
        data-testid="optimiser-apply-best"
        @click="emit('applyBest')"
      >
        {{ t('tester.wfo.optimiser.applyButton') }}
      </button>
      <p v-else-if="!running" class="text-[12px] text-fg">
        {{ t('tester.wfo.optimiser.applied') }}
      </p>
    </template>
    <p v-else class="text-[12px] text-muted">{{ t('tester.wfo.optimiser.noBestYet') }}</p>
  </section>
</template>
