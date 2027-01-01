<script setup lang="ts">
// No live prices here by design: the candle store's freshness semantics
// make per-item quotes unreliable.
//
// The panel's resting state is the list alone. The active symbol's
// fundamentals sit one tap deep behind the entry row at the list's
// foot: the block is tall, it exists only for stock symbols, and as a
// permanent rail resident it crowded the list it neighbours. The
// drill-in swaps the panel's content (the list's scroll position is
// kept across the round trip) and closes itself when the active
// symbol stops having fundamentals, so it can never strand the user
// on a stale symbol's data.

import {
  PhArrowLeft,
  PhBell,
  PhBellRinging,
  PhCaretRight,
  PhChartLine,
  PhCurrencyBtc,
  PhPlus,
  PhX,
} from '@phosphor-icons/vue'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { type SymbolHit } from '@dachart/shared/symbol-hit.interface.js'
import { sourceDisplayName } from '@dachart/shared/candle-helpers.js'
import { type CandleSource, type SymbolRef } from '@dachart/shared/candle-schemas.js'
import { fundamentalsApplies } from '../utils/stocks/fundamentals'
import { useAuthStore } from '../stores/auth-store'
import { useStockScoreStore } from '../stores/stock-score-store'
import { useCommunityStore } from '../stores/community-store'
import { useWatchlistStore } from '../stores/watchlist-store'
import AppButton from './app-button.vue'
import FundamentalsPanel from './fundamentals-panel.vue'
import SymbolSearch from './symbol-search.vue'

interface Props {
  overlay?: boolean
  // The active pane's symbol: the fundamentals entry and drill-in
  // follow it, the way the standalone block did before the drill-in.
  symbolId: string | undefined
  source: CandleSource | undefined
}

const props = withDefaults(defineProps<Props>(), { overlay: false })

const emit = defineEmits<{ load: [ref: SymbolRef]; close: [] }>()

const { t } = useI18n()

const auth = useAuthStore()
const watchlist = useWatchlistStore()
const community = useCommunityStore()
const stockScore = useStockScoreStore()

const _searchOpen = ref(false)
const _fundamentalsOpen = ref(false)
const _rootEl = ref<HTMLElement | undefined>(undefined)
let _listScrollTop = 0

// The same condition the fundamentals block renders by: a Yahoo
// source and a named symbol. Anything else gets no entry at all.
const _fundamentalsApplies = computed(
  () => fundamentalsApplies(props.source) && props.symbolId !== undefined,
)

const _scoreIndex = computed(() =>
  _fundamentalsApplies.value ? stockScore.forSymbol(props.symbolId)?.score?.index : undefined,
)

// The score loads with the symbol, not with the drill-in, so the
// entry row can carry its index as a teaser before anyone taps.
watch(
  () => props.symbolId,
  (symbolId) => {
    if (fundamentalsApplies(props.source) && symbolId !== undefined) {
      void stockScore.load(auth.accessToken, symbolId)
    }
  },
  { immediate: true },
)

// Symbol follows (the watchlist's community extension) load with the
// panel: the bell on each row reads its state from the follow list.
watch(
  () => auth.isAuthenticated,
  (signedIn) => {
    if (signedIn) {
      void community.loadFollows()
    }
  },
  { immediate: true },
)

// A symbol switch to crypto while the drill-in is open returns to
// the list on its own; a switch to another stock just re-renders the
// block for the new symbol.
watch(_fundamentalsApplies, (applies) => {
  if (!applies) {
    _fundamentalsOpen.value = false
  }
})

function openFundamentals(): void {
  _listScrollTop = _rootEl.value?.scrollTop ?? 0
  _fundamentalsOpen.value = true
  if (_rootEl.value !== undefined) {
    _rootEl.value.scrollTop = 0
  }
}

function closeFundamentals(): void {
  _fundamentalsOpen.value = false
  void nextTick(() => {
    if (_rootEl.value !== undefined) {
      _rootEl.value.scrollTop = _listScrollTop
    }
  })
}

function onAdd(hit: SymbolHit): void {
  _searchOpen.value = false
  void watchlist.add(auth.accessToken, { symbolId: hit.symbolId, source: hit.source })
}

function onRemove(itemId: string): void {
  void watchlist.remove(auth.accessToken, itemId)
}
</script>

<template>
  <aside
    ref="_rootEl"
    :class="
      props.overlay
        ? 'fixed inset-0 z-40 flex w-full flex-col gap-2 overflow-y-auto bg-surface p-3'
        : 'flex w-60 shrink-0 flex-col gap-1 rounded-[var(--radius-card)] border border-border bg-surface p-2'
    "
    data-testid="watchlist"
    :aria-label="props.overlay ? t('watchlist.overlay') : undefined"
  >
    <template v-if="_fundamentalsOpen && _fundamentalsApplies">
      <header class="flex items-center gap-1.5 max-[1100px]:min-h-11">
        <AppButton
          :icon="PhArrowLeft"
          :tooltip="t('fundamentals.back')"
          variant="ghost"
          testid="fundamentals-back"
          @click="closeFundamentals"
        />
        <h2 class="min-w-0 truncate text-body font-semibold tracking-label">
          {{ props.symbolId }}
        </h2>
        <span class="flex-1" />
        <AppButton
          v-if="props.overlay"
          :icon="PhX"
          :tooltip="t('watchlist.close')"
          variant="ghost"
          testid="watchlist-close"
          @click="emit('close')"
        />
      </header>
      <FundamentalsPanel bare :symbol-id="props.symbolId" :source="props.source" />
    </template>
    <template v-else>
      <header class="flex items-center gap-1.5 max-[1100px]:min-h-11">
        <h2 class="text-body font-semibold tracking-label">{{ t('watchlist.title') }}</h2>
        <span class="flex-1" />
        <div class="relative">
          <AppButton
            :icon="PhPlus"
            :tooltip="t('watchlist.addSymbol')"
            variant="ghost"
            testid="watchlist-add"
            @click="_searchOpen = !_searchOpen"
          />
          <SymbolSearch v-if="_searchOpen" @select="onAdd" @close="_searchOpen = false" />
        </div>
        <AppButton
          v-if="props.overlay"
          :icon="PhX"
          :tooltip="t('watchlist.close')"
          variant="ghost"
          testid="watchlist-close"
          @click="emit('close')"
        />
      </header>
      <p v-if="watchlist.error" class="text-label text-danger" role="alert">
        {{ watchlist.error }}
      </p>
      <p v-if="watchlist.items.length === 0" class="py-2 text-label text-muted">
        {{ t('watchlist.empty') }}
      </p>
      <ul v-else class="flex flex-col">
        <li
          v-for="item in watchlist.items"
          :key="item.id"
          class="flex items-center gap-1 border-b border-border py-0.5 last:border-b-0"
        >
          <button
            type="button"
            class="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded px-1 py-1 text-left text-body hover:bg-surface-muted max-[1100px]:min-h-11"
            :data-testid="`watchlist-load-${item.symbolId}`"
            :title="t('watchlist.loadTitle', { symbol: item.symbolId })"
            @click="emit('load', { symbolId: item.symbolId, source: item.source })"
          >
            <component
              :is="item.source === 'yahoo' ? PhChartLine : PhCurrencyBtc"
              :size="16"
              class="shrink-0 text-muted"
              aria-hidden="true"
            />
            <span class="truncate font-medium text-fg">{{ item.symbolId }}</span>
            <span class="ml-auto shrink-0 text-caption uppercase tracking-label text-muted">
              {{ sourceDisplayName(item.source) }}
            </span>
          </button>
          <AppButton
            v-if="auth.isAuthenticated"
            :icon="community.isFollowing(item.symbolId) ? PhBellRinging : PhBell"
            :tooltip="
              community.isFollowing(item.symbolId)
                ? t('community.unfollowSymbol', { symbol: item.symbolId })
                : t('community.followSymbol', { symbol: item.symbolId })
            "
            :active="community.isFollowing(item.symbolId)"
            variant="ghost"
            :testid="`watchlist-follow-${item.symbolId}`"
            @click="community.toggleFollow(item.symbolId)"
          />
          <AppButton
            :icon="PhX"
            :tooltip="t('watchlist.remove')"
            variant="ghost"
            :testid="`watchlist-remove-${item.symbolId}`"
            @click="onRemove(item.id)"
          />
        </li>
      </ul>
      <button
        v-if="_fundamentalsApplies"
        type="button"
        class="mt-1 flex min-h-9 w-full items-center gap-2 border-t border-border px-1 py-1.5 text-left text-body hover:bg-surface-muted max-[1100px]:min-h-11"
        data-testid="fundamentals-open"
        @click="openFundamentals"
      >
        <span class="font-medium text-fg">{{ t('fundamentals.title') }}</span>
        <span class="flex-1" />
        <span v-if="_scoreIndex !== undefined" class="numeric shrink-0 text-label text-muted">
          {{ t('fundamentals.scoreTeaser', { index: _scoreIndex }) }}
        </span>
        <PhCaretRight :size="14" class="shrink-0 text-muted" aria-hidden="true" />
      </button>
    </template>
  </aside>
</template>
