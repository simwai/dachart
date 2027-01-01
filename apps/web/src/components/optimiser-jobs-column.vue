<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { type WfoJobEntry } from '../pine/wfo-job-entry.interface.js'

interface Props {
  entries: readonly WfoJobEntry[]
  instanceKey: string
  /** The durable job ids executing right now, across all
   * instances: a row's resume is disabled only while ITS OWN job
   * executes — a job running for another strategy never blocks
   * this strategy's rows. */
  executingJobIds: readonly string[]
}

const props = defineProps<Props>()
const emit = defineEmits<{
  resume: [entry: WfoJobEntry]
  pause: [entry: WfoJobEntry]
  cancel: [entry: WfoJobEntry]
}>()
const { t } = useI18n()

// This instance's job first: it is the one the user came back for,
// and the store's one-job-per-instance rule makes it unique.
const _ordered = computed(() => {
  const own: WfoJobEntry[] = []
  const others: WfoJobEntry[] = []
  for (const entry of props.entries) {
    if (entry.job.context.instanceKey === props.instanceKey) {
      own.push(entry)
    } else {
      others.push(entry)
    }
  }
  return [...own, ...others]
})

function entryExecuting(entry: WfoJobEntry): boolean {
  return props.executingJobIds.includes(entry.job.jobId)
}

function statusLabel(entry: WfoJobEntry): string {
  if (entry.job.status === 'running') {
    return t('tester.wfo.jobRunning')
  }
  if (entry.job.status === 'paused') {
    return t('tester.wfo.jobPaused')
  }
  return t('tester.wfo.jobCancelling')
}

function progressPct(entry: WfoJobEntry): number {
  const progress = entry.progress
  if (progress === undefined || progress.candidatesTotal <= 0) {
    return 0
  }
  return Math.min(100, Math.round((progress.candidatesCompleted / progress.candidatesTotal) * 100))
}

/** The running fold's trial readout, "Trial X of Y", from the
 * progress sidecar: the total is the fold search's own plan (a
 * grid's candidate count, a sampler's budget), so a sidecar
 * without one — written before the readout existed, or between
 * folds — shows the bare count or nothing, never an invented
 * fraction. */
function trialLabel(entry: WfoJobEntry): string | undefined {
  const done = entry.progress?.foldTrials
  if (done === null || done === undefined) {
    return undefined
  }
  const total = entry.progress?.foldTrialsTotal
  return total === null || total === undefined
    ? t('tester.wfo.trialOnly', { done })
    : t('tester.wfo.trialOfTotal', { done, total })
}

function trialPct(entry: WfoJobEntry): number | undefined {
  const done = entry.progress?.foldTrials
  const total = entry.progress?.foldTrialsTotal
  if (done === null || done === undefined || total === null || total === undefined || total <= 0) {
    return undefined
  }
  return Math.min(100, Math.round((done / total) * 100))
}
</script>

<template>
  <section class="flex flex-col gap-1" data-testid="optimiser-jobs-column">
    <h4 class="text-[12px] font-semibold">{{ t('tester.wfo.optimiser.jobsTitle') }}</h4>
    <p v-if="_ordered.length === 0" class="text-[12px] text-muted">
      {{ t('tester.wfo.runsEmpty') }}
    </p>
    <div
      v-for="entry in _ordered"
      :key="entry.job.jobId"
      class="flex flex-col gap-0.5 rounded-md border border-border p-2 text-[12px]"
      data-testid="optimiser-job-row"
    >
      <span class="text-fg">
        {{ entry.job.context.strategyTitle }} · {{ entry.job.context.symbol }} ·
        {{ entry.job.context.appTimeframe }}
        <span class="text-muted">· {{ statusLabel(entry) }}</span>
      </span>
      <span class="text-[11px] text-muted">
        {{ progressPct(entry) }}% · {{ entry.progress?.candidatesCompleted ?? 0 }}/{{
          entry.progress?.candidatesTotal ?? 0
        }}
        <template v-if="trialLabel(entry) !== undefined"> · {{ trialLabel(entry) }} </template>
        <template
          v-if="entry.progress?.bestScore !== undefined && entry.progress?.bestScore !== null"
        >
          · {{ t('tester.wfo.jobBest', { best: entry.progress.bestScore }) }}
        </template>
      </span>
      <div
        v-if="trialPct(entry) !== undefined"
        class="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted"
        role="progressbar"
        :aria-valuemin="0"
        :aria-valuemax="100"
        :aria-valuenow="trialPct(entry)"
        data-testid="optimiser-job-trial-bar"
      >
        <div class="h-full rounded-full bg-accent" :style="{ width: `${trialPct(entry) ?? 0}%` }" />
      </div>
      <div class="flex flex-wrap gap-1">
        <button
          v-if="entry.job.status !== 'cancelled'"
          type="button"
          class="flex min-h-7 items-center rounded border border-border px-2 py-0.5 text-[11px] text-fg outline-none focus:border-accent disabled:opacity-40"
          data-testid="optimiser-job-resume"
          :disabled="entryExecuting(entry)"
          @click="emit('resume', entry)"
        >
          {{ t('tester.wfo.jobResumeButton') }}
        </button>
        <button
          v-if="entry.job.status === 'running'"
          type="button"
          class="flex min-h-7 items-center rounded border border-border px-2 py-0.5 text-[11px] text-muted outline-none focus:border-accent"
          data-testid="optimiser-job-pause"
          @click="emit('pause', entry)"
        >
          {{ t('tester.wfo.jobPauseButton') }}
        </button>
        <button
          v-if="entry.job.status !== 'cancelled'"
          type="button"
          class="flex min-h-7 items-center rounded border border-border px-2 py-0.5 text-[11px] text-muted outline-none focus:border-accent"
          data-testid="optimiser-job-cancel"
          @click="emit('cancel', entry)"
        >
          {{ t('tester.wfo.cancelButton') }}
        </button>
      </div>
    </div>
  </section>
</template>
