<script setup lang="ts">
// The script page: the publication's public record. A preview chart
// runs the published source through the Pine engine on the first
// tagged symbol's daily candles (closed bars only, like every run in
// the app), over the description, the read-only highlighted source,
// the view count, Published/Updated dates and the release-note
// history. Boost, flat comments, report and the admin hide sit where
// a reader expects them. The editor is never reused as this page:
// Add to chart applies the script to the reader's chart directly,
// and the separate editor action is the explicit fork — the owner's
// own button selects their saved script instead. The owner edits
// title, description and tags here while the 15-minute window is
// open; source updates are published from the editor, where the code
// actually lives.
import { PhChartLine, PhEye, PhEyeSlash, PhFlag, PhPencilSimple } from '@phosphor-icons/vue'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import type { Candle } from '@dachart/shared/candle.interface.js'
import { candleSeriesResponseSchema } from '@dachart/shared/api-types.js'
import { PINE_PROTOCOL_VERSION } from '@dachart/shared/pine.js'
import { type PineCandle } from '@dachart/shared/pine-candle.interface.js'
import { type PineSeriesView } from '@dachart/shared/pine-series-view.interface.js'
import { libraryHref } from '../api/community-client'
import { getJson } from '../api/http-client'
import AppButton from '../components/app-button.vue'
import BoostButton from '../components/boost-button.vue'
import CommentSection from '../components/comment-section.vue'
import LibraryShell from '../components/library-shell.vue'
import MarkdownContent from '../components/markdown-content.vue'
import MarkdownDescriptionField from '../components/markdown-description-field.vue'
import ScriptPreviewChart from '../components/script-preview-chart.vue'
import SourceCodeView from '../components/source-code-view.vue'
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
const _editOpen = ref(false)
const _editTitle = ref('')
const _editDescription = ref('')
const _editSymbols = ref('')
const _hiddenNow = ref(false)

const _detail = computed(() => community.detail)

// The direct-edit window the server enforces (publish time + 15
// minutes) as the page's own clock reads it; the server stays the
// authority — a stale page that submits late gets its refusal.
const _editWindowOpen = computed(
  () => _detail.value !== undefined && Number(_detail.value.editableUntil) * 1000 > Date.now(),
)

onMounted(async () => {
  await community.loadDetail(props.publicationId)
  const detail = community.detail
  if (detail === undefined) {
    return
  }
  _editTitle.value = detail.title
  _editDescription.value = detail.description
  _editSymbols.value = detail.symbols.join(', ')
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
    timeframe: '1d',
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

async function onEdit(): Promise<void> {
  if (_editTitle.value.trim() === '' || _editDescription.value.trim() === '') {
    return
  }
  const symbols = _editSymbols.value
    .split(',')
    .map((symbol) => symbol.trim())
    .filter((symbol) => symbol !== '')
    .slice(0, 5)
  const done = await community.editPublication(props.publicationId, {
    title: _editTitle.value.trim(),
    description: _editDescription.value.trim(),
    symbols,
  })
  if (done) {
    _editOpen.value = false
  }
}

// The chart hand-off carries its mode explicitly: 'apply' puts the
// script on the reader's chart with the editor staying closed, while
// 'editor' is the deliberate fork into the Pine editor. The owner's
// fork carries their saved script's id, so the chart selects the
// original instead of spawning a copy of the published snapshot.
function handOffToChart(mode: 'apply' | 'editor'): void {
  const detail = community.detail
  if (detail === undefined) {
    return
  }
  try {
    window.localStorage.setItem(
      'dachart.pendingScript',
      JSON.stringify({
        mode,
        name: detail.title,
        source: detail.source,
        ...(mode === 'editor' && detail.scriptId !== undefined
          ? { scriptId: detail.scriptId }
          : {}),
      }),
    )
  } catch {
    // Storage can be unavailable (private mode); the source stays
    // copyable from the page, so the hand-off is a convenience only.
  }
  const prefix = window.location.pathname.startsWith('/app/') ? '/app' : ''
  window.location.href = `${prefix}/`
}

function onAddToChart(): void {
  handOffToChart('apply')
}

function onOpenInEditor(): void {
  handOffToChart('editor')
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
        <p class="flex flex-wrap items-center gap-x-2 text-body text-muted">
          <span>{{ t('community.published', { date: dateLabel(_detail.publishedAt) }) }}</span>
          <span>·</span>
          <span>{{ t('community.updated', { date: dateLabel(_detail.updatedAt) }) }}</span>
          <span>·</span>
          <span class="inline-flex items-center gap-1">
            <PhEye :size="14" aria-hidden="true" />
            {{ _detail.views }} {{ t('community.views') }}
          </span>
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

      <MarkdownContent :source="_detail.description" />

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
          v-if="auth.isAuthenticated"
          :icon="PhPencilSimple"
          :label="t(_detail.mine ? 'community.openInEditor' : 'community.forkInEditor')"
          testid="open-in-editor"
          @click="onOpenInEditor"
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

      <section v-if="_detail.mine" class="flex flex-col gap-2">
        <h2 class="text-title font-medium">{{ t('community.yourPublication') }}</h2>
        <template v-if="_editWindowOpen">
          <AppButton
            v-if="!_editOpen"
            :icon="PhPencilSimple"
            :label="t('community.editPublication')"
            testid="edit-open"
            @click="_editOpen = true"
          />
          <form
            v-else
            class="flex flex-col gap-2 rounded-md border border-border bg-surface p-3"
            @submit.prevent="onEdit"
          >
            <label class="flex flex-col gap-1 text-body">
              {{ t('community.publishName') }}
              <input
                v-model="_editTitle"
                class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg"
                maxlength="120"
                data-testid="edit-title"
              />
            </label>
            <div class="flex flex-col gap-1 text-body">
              <span>{{ t('community.publishDescription') }}</span>
              <MarkdownDescriptionField
                v-model="_editDescription"
                surface="edit"
                :rows="4"
                :maxlength="5000"
                testid="edit-description"
              />
            </div>
            <label class="flex flex-col gap-1 text-body">
              {{ t('community.publishSymbols') }}
              <input
                v-model="_editSymbols"
                class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg"
                data-testid="edit-symbols"
              />
            </label>
            <AppButton
              :icon="PhPencilSimple"
              :label="t('community.editSubmit')"
              variant="primary"
              type="submit"
              testid="edit-submit"
            />
          </form>
        </template>
        <p v-else class="text-body text-muted">{{ t('community.editClosed') }}</p>
        <p class="text-body text-muted">{{ t('community.updateFromEditor') }}</p>
      </section>

      <section class="flex flex-col gap-2">
        <h2 class="text-title font-medium">{{ t('community.source') }}</h2>
        <SourceCodeView :source="_detail.source" />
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
