<script setup lang="ts">
// The script page: the publication's public record. A preview chart
// runs the published source through the Pine engine on the first
// tagged symbol's daily candles (closed bars only, like every run in
// the app), over the description, source, Published/Updated dates and
// the release-note history. Boost, flat comments, report and the
// admin hide sit where a reader expects them; Add to chart hands the
// script to the chart surface through the pending-script channel the
// chart reads on boot.
import { PhChartLine, PhEyeSlash, PhFlag, PhRocketLaunch } from '@phosphor-icons/vue'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import type { Candle } from '@dachart/shared/candle.js'
import { candleSeriesResponseSchema } from '@dachart/shared/api-types.js'
import { PINE_PROTOCOL_VERSION } from '@dachart/shared/pine.js'
import { type PineCandle } from '@dachart/shared/pine-candle.js'
import { type PineSeriesView } from '@dachart/shared/pine-series-view.js'
import { libraryHref } from '../api/community-client'
import { getJson } from '../api/http-client'
import AppButton from '../components/app-button.vue'
import BoostButton from '../components/boost-button.vue'
import CommentSection from '../components/comment-section.vue'
import LibraryShell from '../components/library-shell.vue'
import ScriptPreviewChart from '../components/script-preview-chart.vue'
import { formatDate } from '../i18n'
import { useAuthStore } from '../stores/auth-store'
import { useCommunityStore } from '../stores/community-store'
import { usePineStore } from '../stores/pine-store'
import { setPageMeta } from '../utils/page-meta'

interface Props {
  publicationId: string
}

const props = defineProps<Props>()

const { t } = useI18n()
const community = useCommunityStore()
const auth = useAuthStore()
const pine = usePineStore()

const _candles = ref<readonly Candle[]>([])
const _series = ref<readonly PineSeriesView[]>([])
const _reportOpen = ref(false)
const _reportReason = ref('')
const _reportSent = ref(false)
const _updateOpen = ref(false)
const _updateSource = ref('')
const _updateNote = ref('')
const _hiddenNow = ref(false)

const _detail = computed(() => community.detail)

onMounted(async () => {
  await community.loadDetail(props.publicationId)
  const detail = community.detail
  if (detail === undefined) {
    return
  }
  _updateSource.value = detail.source
  setPageMeta(`${detail.title} by ${detail.authorName} — DaChart`, detail.description.slice(0, 300))
  await loadPreview()
})

async function loadPreview(): Promise<void> {
  const detail = community.detail
  if (detail === undefined) {
    return
  }
  const symbol = detail.symbols[0] ?? 'BINANCE:BTCUSDT'
  const params = new URLSearchParams({
    symbolId: symbol,
    timeframe: '1D',
    source: 'bybit',
    limit: '300',
  })
  const result = await getJson(
    `/candles/crypto?${params.toString()}`,
    candleSeriesResponseSchema,
    auth.accessToken ?? undefined,
  )
  if (!result.ok || result.value.candles.length === 0) {
    return
  }
  // Closed candles only: the last bar of a live series can still be
  // forming, and a preview that repaints would misstate the script.
  const closed = result.value.candles.slice(0, -1)
  _candles.value = closed
  const pineCandles: PineCandle[] = closed.map((candle) => ({
    time: candle.timeMs,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
    volume: candle.volume,
  }))
  const outcome = await pine.runDetached({
    protocolVersion: PINE_PROTOCOL_VERSION,
    source: detail.source,
    symbol,
    timeframe: 'D',
    candles: pineCandles,
    inputs: {},
  })
  if (outcome.ok) {
    _series.value = outcome.value.series
  }
}

function dateLabel(epochSeconds: string): string {
  return formatDate(new Date(Number(epochSeconds) * 1000))
}

async function onReport(): Promise<void> {
  const reason = _reportReason.value.trim()
  if (reason === '') {
    return
  }
  const sent = await community.report(props.publicationId, reason)
  if (sent) {
    _reportSent.value = true
    _reportOpen.value = false
  }
}

async function onHide(): Promise<void> {
  const hidden = await community.hide(props.publicationId)
  if (hidden) {
    _hiddenNow.value = true
  }
}

async function onUpdate(): Promise<void> {
  const note = _updateNote.value.trim()
  if (note === '' || _updateSource.value.trim() === '') {
    return
  }
  const done = await community.updatePublication(props.publicationId, {
    source: _updateSource.value,
    releaseNote: note,
  })
  if (done) {
    _updateOpen.value = false
    _updateNote.value = ''
    _updateSource.value = community.detail?.source ?? _updateSource.value
  }
}

function onAddToChart(): void {
  const detail = community.detail
  if (detail === undefined) {
    return
  }
  // The chart reads this hand-off on boot: the reader lands on the
  // chart with the script loaded in the Pine editor, one Run away
  // from seeing it on their own symbol and timeframe.
  try {
    window.localStorage.setItem(
      'dachart.pendingScript',
      JSON.stringify({ name: detail.title, source: detail.source }),
    )
  } catch {
    // Storage can be unavailable (private mode); the source stays
    // copyable from the page, so the hand-off is a convenience only.
  }
  const prefix = window.location.pathname.startsWith('/app/') ? '/app' : ''
  window.location.href = `${prefix}/`
}
</script>

<template>
  <LibraryShell>
    <p v-if="community.error && !_detail" class="text-body text-danger" role="alert">
      {{ t('community.loadFailed') }}
    </p>
    <template v-if="_detail">
      <div class="flex flex-col gap-2">
        <h1 class="text-title font-semibold">{{ _detail.title }}</h1>
        <p class="text-body text-muted">
          {{ t('community.by', { author: '' }) }}
          <a class="text-fg hover:text-accent" :href="libraryHref(`/author/${_detail.authorId}`)">
            {{ _detail.authorName }}
          </a>
          <template v-if="_detail.originalAuthor">
            · {{ t('community.originalAuthor') }}: {{ _detail.originalAuthor }}
          </template>
        </p>
        <p class="text-body text-muted">
          {{ t('community.published', { date: dateLabel(_detail.publishedAt) }) }}
          ·
          {{ t('community.updated', { date: dateLabel(_detail.updatedAt) }) }}
        </p>
        <p class="text-body text-muted">{{ t('community.licence') }}: {{ _detail.licenceNote }}</p>
        <div v-if="_detail.symbols.length > 0" class="flex flex-wrap gap-1">
          <span
            v-for="symbol in _detail.symbols"
            :key="symbol"
            class="rounded-full bg-surface-muted px-2 py-0.5 text-caption text-muted"
          >
            {{ symbol }}
          </span>
        </div>
      </div>

      <div
        v-if="_candles.length > 0"
        class="overflow-hidden rounded-md border border-border"
        data-testid="script-preview"
      >
        <ScriptPreviewChart :candles="_candles" :series="_series" />
      </div>

      <p class="text-body whitespace-pre-wrap">{{ _detail.description }}</p>

      <div class="flex flex-wrap items-center gap-2">
        <BoostButton
          :boosts="_detail.boosts"
          :boosted-by-me="_detail.boostedByMe"
          :publication-id="_detail.id"
          @toggle="(id) => community.toggleBoost(id)"
        />
        <AppButton
          :icon="PhChartLine"
          :label="t('community.addToChart')"
          variant="primary"
          testid="add-to-chart"
          @click="onAddToChart"
        />
        <AppButton
          v-if="auth.isAuthenticated && !_detail.mine"
          :icon="PhFlag"
          :label="t('community.report')"
          testid="report-open"
          @click="_reportOpen = !_reportOpen"
        />
        <AppButton
          v-if="auth.user?.isAdmin"
          :icon="PhEyeSlash"
          :label="t('community.hide')"
          variant="danger"
          testid="admin-hide"
          @click="onHide"
        />
      </div>
      <p v-if="_hiddenNow" class="text-body text-muted">{{ t('community.hidden') }}</p>
      <p v-if="_reportSent" class="text-body text-muted">{{ t('community.reportSent') }}</p>
      <p v-if="community.error === 'sign-in-required'" class="text-body text-muted">
        {{ t('community.signInRequired') }}
      </p>

      <form
        v-if="_reportOpen"
        class="flex flex-col gap-2 rounded-md border border-border bg-surface p-3"
        @submit.prevent="onReport"
      >
        <textarea
          v-model="_reportReason"
          class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg"
          rows="3"
          maxlength="500"
          :placeholder="t('community.reportReasonPlaceholder')"
          :aria-label="t('community.reportReasonPlaceholder')"
        />
        <AppButton
          :icon="PhFlag"
          :label="t('community.reportSubmit')"
          type="submit"
          testid="report-submit"
        />
      </form>

      <section class="flex flex-col gap-2">
        <h2 class="text-title font-medium">{{ t('community.source') }}</h2>
        <pre
          class="max-h-96 overflow-auto rounded-md border border-border bg-surface p-3 text-caption whitespace-pre-wrap"
          data-testid="script-source"
          >{{ _detail.source }}</pre>
      </section>

      <section class="flex flex-col gap-2">
        <h2 class="text-title font-medium">{{ t('community.releaseNotes') }}</h2>
        <p v-if="_detail.versions.length === 0" class="text-body text-muted">
          {{ t('community.noReleaseNotes') }}
        </p>
        <ul v-else class="flex flex-col gap-2">
          <li
            v-for="version in _detail.versions"
            :key="version.id"
            class="rounded-md border border-border bg-surface p-2.5"
          >
            <p class="text-caption text-muted">{{ dateLabel(version.createdAt) }}</p>
            <p class="mt-1 text-body whitespace-pre-wrap">{{ version.note }}</p>
          </li>
        </ul>
        <template v-if="_detail.mine">
          <p class="text-body text-muted">{{ t('community.editClosed') }}</p>
          <AppButton
            v-if="!_updateOpen"
            :icon="PhRocketLaunch"
            :label="t('community.updateTitle')"
            testid="update-open"
            @click="_updateOpen = true"
          />
          <form
            v-else
            class="flex flex-col gap-2 rounded-md border border-border bg-surface p-3"
            @submit.prevent="onUpdate"
          >
            <label class="flex flex-col gap-1 text-body">
              {{ t('community.updateSource') }}
              <textarea
                v-model="_updateSource"
                class="rounded-md border border-border bg-surface-muted px-2 py-1.5 font-mono text-caption text-fg"
                rows="10"
                data-testid="update-source"
              />
            </label>
            <label class="flex flex-col gap-1 text-body">
              {{ t('community.updateNote') }}
              <input
                v-model="_updateNote"
                class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg"
                maxlength="2000"
                data-testid="update-note"
              />
            </label>
            <AppButton
              :icon="PhRocketLaunch"
              :label="t('community.updateSubmit')"
              variant="primary"
              type="submit"
              testid="update-submit"
            />
          </form>
        </template>
      </section>

      <CommentSection
        :comments="community.comments"
        :next-cursor="community.commentsCursor"
        :publication-id="_detail.id"
        @submit="(body) => community.addComment(_detail!.id, body)"
        @load-more="community.loadComments(_detail!.id)"
      />
    </template>
  </LibraryShell>
</template>
