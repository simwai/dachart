<script setup lang="ts">
// No live prices here by design: the candle store's freshness semantics
// make per-item quotes unreliable.

import { PhChartLine, PhCurrencyBtc, PhPlus, PhX } from "@phosphor-icons/vue"
import { ref } from "vue"
import { useI18n } from "vue-i18n"

import type { SymbolHit } from "../../shared/api-types.js"
import { sourceDisplayName, type SymbolRef } from "../../shared/candle.js"
import { useAuthStore } from "../stores/auth-store"
import { useWatchlistStore } from "../stores/watchlist-store"
import AppButton from "./app-button.vue"
import SymbolSearch from "./symbol-search.vue"

interface Props {
  overlay?: boolean
}

const props = withDefaults(defineProps<Props>(), { overlay: false })

const emit = defineEmits<{ load: [ref: SymbolRef]; close: [] }>()

const { t } = useI18n()

const auth = useAuthStore()
const watchlist = useWatchlistStore()

const _searchOpen = ref(false)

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
    :class="
      props.overlay
        ? 'fixed inset-0 z-40 flex w-full flex-col gap-2 overflow-y-auto bg-surface p-3'
        : 'flex w-60 shrink-0 flex-col gap-1 rounded-[var(--radius-card)] border border-border bg-surface p-2'
    "
    data-testid="watchlist"
    :aria-label="props.overlay ? t('watchlist.overlay') : undefined"
  >
    <header class="flex items-center gap-1.5 max-[1100px]:min-h-11">
      <h2 class="text-body font-semibold tracking-label">{{ t("watchlist.title") }}</h2>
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
      {{ t("watchlist.empty") }}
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
          :icon="PhX"
          :tooltip="t('watchlist.remove')"
          variant="ghost"
          :testid="`watchlist-remove-${item.symbolId}`"
          @click="onRemove(item.id)"
        />
      </li>
    </ul>
    <!-- Extension point below the list: the chart view slots the
         active symbol's fundamentals block here, so the phone
         overlay (where this panel is the whole symbol area) carries
         it too, not just the desktop rail. -->
    <slot />
  </aside>
</template>
