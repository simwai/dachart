<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { resolveWfoAxes } from '@dachart/shared/wfo-axes-helpers.js'

import { formatNumber } from '../i18n'
import { type WfoJobEntry } from '../pine/wfo-job-entry.interface.js'
import { type WfoLiveDetail } from '../pine/wfo-live-detail.interface.js'
import { formatWfoDuration, wfoEta } from '../pine/wfo-eta.js'
import { wfoModeLabelKey } from '../pine/wfo-panel-title.js'
import OptimiserBestCard from './optimiser-best-card.vue'

interface Props {
  entries: readonly WfoJobEntry[]
  instanceKey: string
  /** The durable job ids executing right now, across all
   * instances: a row's resume is disabled only while ITS OWN job
   * executes — a job running for another strategy never blocks
   * this strategy's rows. */
  executingJobIds: readonly string[]
  /** The one live state for the job executing in this panel, if
   * any: its full detail renders inline in its own list entry,
   * fed by the session's live progress — never by the durable
   * sidecar its neighbours read. */
  live?: WfoLiveDetail | undefined
}

const props = defineProps<Props>()
const emit = defineEmits<{
  resume: [entry: WfoJobEntry]
  pause: [entry: WfoJobEntry]
  cancel: [entry: WfoJobEntry]
  applyBest: []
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

function formatScore(value: number): string {
  return formatNumber(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

function entryExecuting(entry: WfoJobEntry): boolean {
  return props.executingJobIds.includes(entry.job.jobId)
}

function isLive(entry: WfoJobEntry): boolean {
  return props.live?.jobId === entry.job.jobId
}

function modeLabel(entry: WfoJobEntry): string {
  return t(wfoModeLabelKey(resolveWfoAxes(entry.job.context.config).validation))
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

function bestSoFarLabel(entry: WfoJobEntry): string | undefined {
  const best = entry.progress?.bestScore
  return best === null || best === undefined ? undefined : formatScore(best)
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

function liveTrialLabel(): string | undefined {
  const progress = props.live?.progress
  if (progress?.foldTrials === undefined) {
    return undefined
  }
  return progress.foldTrialsTotal === undefined
    ? t('tester.wfo.trialOnly', { done: progress.foldTrials })
    : t('tester.wfo.trialOfTotal', {
        done: progress.foldTrials,
        total: progress.foldTrialsTotal,
      })
}

function liveTrialPct(): number | undefined {
  const progress = props.live?.progress
  if (
    progress?.foldTrials === undefined ||
    progress.foldTrialsTotal === undefined ||
    progress.foldTrialsTotal <= 0
  ) {
    return undefined
  }
  return Math.min(100, Math.round((progress.foldTrials / progress.foldTrialsTotal) * 100))
}

function liveProgressPct(): number {
  const progress = props.live?.progress
  if (progress === undefined || progress.candidatesTotal <= 0) {
    return 0
  }
  return Math.min(
    100,
    Math.round((progress.candidatesCompleted / progress.candidatesTotal) * 100),
  )
}

/** The honest time-left line: a duration projected from the
 * measured rate, or the rate itself when the projection runs
 * past the plausible bound — never a probe extrapolation. */
function liveEtaLabel(): string | undefined {
  const progress = props.live?.progress
  if (progress === undefined) {
    return undefined
  }
  const eta = wfoEta(progress.elapsedMs, progress.candidatesCompleted, progress.candidatesTotal)
  if (eta.kind === 'duration') {
    return t('tester.wfo.remaining', { time: formatWfoDuration(eta.remainingMs) })
  }
  if (eta.kind === 'rate') {
    return t('tester.wfo.rateLine', {
      rate: formatScore(eta.perMinute),
      remaining: eta.remaining,
    })
  }
  return undefined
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
        <span class="text-muted">· {{ statusLabel(entry) }} · {{ modeLabel(entry) }}</span>
      </span>
      <span v-if="!isLive(entry)" class="text-[11px] text-muted">
        {{ progressPct(entry) }}% · {{ entry.progress?.candidatesCompleted ?? 0 }}/{{
          entry.progress?.candidatesTotal ?? 0
        }}
        <template v-if="trialLabel(entry) !== undefined"> · {{ trialLabel(entry) }} </template>
        <template v-if="bestSoFarLabel(entry) !== undefined">
          · {{ t('tester.wfo.jobBestSoFar', { best: bestSoFarLabel(entry) }) }}
        </template>
      </span>
      <div
        v-if="!isLive(entry) && trialPct(entry) !== undefined"
        class="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted"
        role="progressbar"
        :aria-valuemin="0"
        :aria-valuemax="100"
        :aria-valuenow="trialPct(entry)"
        data-testid="optimiser-job-trial-bar"
      >
        <div class="h-full rounded-full bg-accent" :style="{ width: `${trialPct(entry) ?? 0}%` }" />
      </div>
      <!-- The executing job's full live detail, inline in its own
           entry and fed by the one live source: best-so-far card,
           fold and trial progress, elapsed and the measured-rate
           estimate. There is no second block below the list. -->
      <div
        v-if="isLive(entry) && props.live !== undefined"
        class="mt-1 flex flex-col gap-1"
        data-testid="optimiser-live-detail"
      >
        <OptimiserBestCard
          :best="props.live.best"
          :score-kind="props.live.scoreKind"
          :curve="props.live.curve"
          :equity="[]"
          :settled="false"
          :running="true"
          :input-titles="props.live.inputTitles"
          @apply-best="emit('applyBest')"
        />
        <p class="text-[12px] text-fg" data-testid="optimiser-live-progress">
          {{
            t('tester.wfo.progressLine', {
              done: props.live.progress.foldsCompleted,
              total: props.live.progress.foldsTotal,
              candidates: props.live.progress.candidatesCompleted,
            })
          }}
        </p>
        <p
          v-if="liveTrialLabel() !== undefined"
          class="text-[12px] text-muted"
          data-testid="optimiser-live-search"
        >
          {{ liveTrialLabel() }}
          ·
          {{
            t('tester.wfo.jobBestFold', {
              best:
                props.live.progress.bestScore === undefined
                  ? t('tester.wfo.notAvailable')
                  : formatScore(props.live.progress.bestScore),
            })
          }}
          <template v-if="props.live.progress.bestClosedTrades !== undefined">
            ·
            {{
              t('tester.wfo.progressBestTrades', {
                count: props.live.progress.bestClosedTrades,
              })
            }}
          </template>
        </p>
        <div
          v-if="liveTrialPct() !== undefined"
          class="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted"
          role="progressbar"
          :aria-valuemin="0"
          :aria-valuemax="100"
          :aria-valuenow="liveTrialPct()"
          data-testid="optimiser-live-trial-bar"
        >
          <div class="h-full rounded-full bg-accent" :style="{ width: `${liveTrialPct()}%` }" />
        </div>
        <div
          class="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted"
          role="progressbar"
          :aria-valuemin="0"
          :aria-valuemax="100"
          :aria-valuenow="liveProgressPct()"
          data-testid="optimiser-live-progress-bar"
        >
          <div class="h-full rounded-full bg-accent" :style="{ width: `${liveProgressPct()}%` }" />
        </div>
        <p class="text-[12px] text-muted">
          {{
            t('tester.wfo.elapsed', { time: formatWfoDuration(props.live.progress.elapsedMs) })
          }}
          <template v-if="liveEtaLabel() !== undefined"> · {{ liveEtaLabel() }} </template>
        </p>
        <p class="text-[11px] text-muted">{{ t('tester.wfo.closeKeepsJob') }}</p>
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
