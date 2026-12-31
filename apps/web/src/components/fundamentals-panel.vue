<script setup lang="ts">
// The fundamentals block follows the active pane's symbol the way
// TradingView's details widget does: it exists only for Yahoo-served
// (stock) symbols and renders nothing at all for crypto, so a pane
// switch never leaves a stale or empty card behind.
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import type { CandleSource } from '@dachart/shared/candle-schemas.js'
import {
  buildFundamentalsRows,
  fundamentalsApplies,
  rangePosition,
} from '../utils/stocks/fundamentals'
import OwnershipSections from './ownership-sections.vue'
import StockScoreBlock from './stock-score-block.vue'
import { formatIsoMinute } from '../utils/format/time-format'
import { useAuthStore } from '../stores/auth-store'
import { useFundamentalsStore } from '../stores/fundamentals-store'

interface Props {
  symbolId: string | undefined
  source: CandleSource | undefined
  // Bare drops the card chrome and the symbol in the header: the
  // watchlist drill-in already frames the block and names the symbol
  // in its own header row, so repeating either would nest a card in
  // a card and print the symbol twice.
  bare?: boolean
}

const props = defineProps<Props>()

const { t } = useI18n()

const auth = useAuthStore()
const fundamentals = useFundamentalsStore()

const _applies = computed(() => fundamentalsApplies(props.source) && props.symbolId !== undefined)
const _data = computed(() => (_applies.value ? fundamentals.forSymbol(props.symbolId) : undefined))
const _failed = computed(() => _applies.value && fundamentals.failedFor(props.symbolId))
const _rows = computed(() => (_data.value === undefined ? [] : buildFundamentalsRows(_data.value)))
const _rangePosition = computed(() =>
  _data.value === undefined ? undefined : rangePosition(_data.value),
)
const _fetchedLabel = computed(() =>
  _data.value === undefined
    ? undefined
    : t('fundamentals.sourceNote', {
        time: `${formatIsoMinute(Date.parse(_data.value.fetchedAt))} UTC`,
      }),
)

watch(
  () => props.symbolId,
  (symbolId) => {
    if (fundamentalsApplies(props.source) && symbolId !== undefined) {
      void fundamentals.load(auth.accessToken, symbolId)
    }
  },
  { immediate: true },
)
</script>

<template>
  <section
    v-if="_applies"
    :class="
      props.bare
        ? 'flex flex-col gap-1'
        : 'flex flex-col gap-1 rounded-[var(--radius-card)] border border-border bg-surface p-2'
    "
    data-testid="fundamentals"
    :aria-label="t('fundamentals.title')"
  >
    <header class="flex items-baseline gap-1.5">
      <h3 class="text-body font-semibold tracking-label">{{ t('fundamentals.title') }}</h3>
      <span v-if="!props.bare" class="min-w-0 flex-1 truncate text-caption text-muted">
        {{ props.symbolId }}
      </span>
      <span v-else class="flex-1" />
      <span
        v-if="_data?.currency"
        class="shrink-0 text-caption uppercase tracking-label text-muted"
      >
        {{ _data.currency }}
      </span>
    </header>
    <p v-if="_failed" class="py-1 text-label text-muted">{{ t('fundamentals.unavailable') }}</p>
    <p v-else-if="_data === undefined" class="py-1 text-label text-muted">
      {{ t('fundamentals.loading') }}
    </p>
    <dl v-else class="flex flex-col">
      <div
        v-for="row in _rows"
        :key="row.key"
        class="flex items-baseline justify-between gap-2 border-b border-border py-1 last:border-b-0"
      >
        <dt class="shrink-0 text-label text-muted">{{ t(`fundamentals.${row.key}`) }}</dt>
        <dd class="numeric min-w-0 text-right text-label text-fg">
          <template v-if="row.value !== undefined">
            {{ row.value }}
            <span
              v-if="row.key === 'range52Week' && _rangePosition !== undefined"
              class="relative mt-1 block h-1 rounded bg-surface-muted"
              aria-hidden="true"
            >
              <span
                class="absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"
                :style="{ left: `${_rangePosition * 100}%` }"
              />
            </span>
          </template>
          <span v-else class="text-muted">–</span>
        </dd>
      </div>
    </dl>
    <StockScoreBlock :symbol-id="props.symbolId" :source="props.source" />
    <OwnershipSections :symbol-id="props.symbolId" :source="props.source" />
    <p v-if="_fetchedLabel" class="pt-0.5 text-caption text-muted">{{ _fetchedLabel }}</p>
  </section>
</template>
