<script setup lang="ts">
// The header ticker row: one chip per open pane, so the tickers a
// layout carries are visible -- and changeable -- where the user
// looks for them. Until now the only way to open a second or third
// ticker was the pane-count buttons (desktop) or a sheet entry
// (phone), neither of which mentions tickers at all, and with a
// single pane nothing on screen hinted that more were possible.
// The chips ARE the layout's panes: add and remove go through the
// layout store, so the row can never drift from what is persisted
// (account layouts on the server, the guest workspace locally).

import { PhPlus, PhX } from '@phosphor-icons/vue'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { type SymbolHit } from '@dachart/shared/symbol-hit.interface.js'
import { sourceDisplayName } from '@dachart/shared/candle-helpers.js'
import { MAX_PANES } from '@dachart/shared/layout.js'
import { useLayoutStore } from '../stores/layout-store'
import { activeIndexAfterRemove } from '../utils/market/ticker-row'
import AppButton from './app-button.vue'
import SymbolSearch from './symbol-search.vue'

interface Props {
  activeIndex: number
  // Stacked renders the chips as full-width rows for the phone layout
  // switcher popover; the horizontal bar stays the default.
  stacked?: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{ select: [index: number] }>()

const { t } = useI18n()

const layout = useLayoutStore()

const _searchOpen = ref(false)

function onAddTicker(hit: SymbolHit): void {
  _searchOpen.value = false
  const current = layout.panes[props.activeIndex]
  const index = layout.addPane({ symbolId: hit.symbolId, source: hit.source }, current?.timeframe)
  if (index >= 0) {
    emit('select', index)
  }
}

function onRemoveTicker(index: number): void {
  layout.removePane(index)
  // Keep the parent's active pane pointing at the same ticker.
  emit('select', activeIndexAfterRemove(props.activeIndex, index, layout.panes.length))
}
</script>

<template>
  <nav
    class="flex min-w-0 gap-1 px-1"
    :class="props.stacked ? 'flex-col items-stretch' : 'items-center overflow-x-auto'"
    :aria-label="t('chart.tickers.row')"
    data-testid="ticker-row"
  >
    <div
      v-for="(pane, index) in layout.panes"
      :key="index"
      class="group flex shrink-0 items-center rounded-md border"
      :class="[
        props.stacked ? 'w-full' : undefined,
        index === props.activeIndex
          ? 'border-accent bg-surface-muted text-fg'
          : 'border-border bg-surface text-muted',
      ]"
    >
      <button
        type="button"
        class="flex min-h-9 min-w-0 items-center gap-1.5 py-1 pr-1 pl-2 text-left"
        :aria-current="index === props.activeIndex ? 'page' : undefined"
        :aria-label="
          t('chart.pane.showPane', {
            index: index + 1,
            symbol: pane.symbolId,
            timeframe: pane.timeframe,
          })
        "
        :title="
          t('chart.pane.paneTitle', {
            index: index + 1,
            symbol: pane.symbolId,
            timeframe: pane.timeframe,
          })
        "
        :data-testid="`pane-tab-${index}`"
        @click="emit('select', index)"
      >
        <span class="min-w-0 truncate text-body font-medium">
          {{ index + 1 }}. {{ pane.symbolId }}
        </span>
        <span class="shrink-0 text-caption">{{ pane.timeframe }}</span>
        <span class="shrink-0 text-caption max-[480px]:hidden">
          · {{ sourceDisplayName(pane.source) }}
        </span>
      </button>
      <button
        v-if="layout.panes.length > 1"
        type="button"
        class="mr-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded text-muted transition-opacity hover:bg-surface hover:text-fg focus-visible:opacity-100 min-[1101px]:opacity-0 min-[1101px]:group-hover:opacity-100"
        :aria-label="t('chart.tickers.remove', { symbol: pane.symbolId })"
        :title="t('chart.tickers.remove', { symbol: pane.symbolId })"
        :data-testid="`ticker-remove-${index}`"
        @click="onRemoveTicker(index)"
      >
        <PhX :size="12" aria-hidden="true" />
      </button>
    </div>
    <div class="ticker-add-wrap relative shrink-0">
      <AppButton
        :icon="PhPlus"
        :tooltip="t('chart.tickers.add')"
        :active="_searchOpen"
        :disabled="layout.panes.length >= MAX_PANES"
        testid="ticker-add"
        @click="_searchOpen = !_searchOpen"
      />
      <SymbolSearch v-if="_searchOpen" @select="onAddTicker" @close="_searchOpen = false" />
    </div>
  </nav>
</template>

<style scoped>
/* The add button sits on the chips' 36px line: AppButton's 44px
   touch floor below 1100px would tower over the chips beside it.
   36px is the compact touch floor the pane strip uses for the
   same reason -- small enough to read as part of the tab bar,
   still comfortably tappable. */
.ticker-add-wrap :deep(.app-button) {
  width: 36px;
  min-width: 36px;
  height: 36px;
  min-height: 36px;
  padding: 0;
}
</style>
