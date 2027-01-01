<script setup lang="ts">
import { PhChartLine, PhCurrencyBtc, PhMagnifyingGlass, PhX } from '@phosphor-icons/vue'
import { nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { type SymbolHit } from '@dachart/shared/symbol-hit.interface.js'
import { sourceDisplayName } from '@dachart/shared/candle-helpers.js'
import { useSymbolSearch } from '../composables/use-symbol-search'
import { useAuthStore } from '../stores/auth-store'
import AppButton from './app-button.vue'

const emit = defineEmits<{ select: [hit: SymbolHit]; close: [] }>()
const props = defineProps<{ preferredSource?: string }>()

const { t } = useI18n()

const auth = useAuthStore()
const { query, results, loading, error } = useSymbolSearch(
  () => auth.accessToken,
  () => props.preferredSource,
)

const _highlight = ref(0)
const _input = ref<HTMLInputElement | undefined>(undefined)

onMounted(() => {
  void nextTick(() => {
    _input.value?.focus()
  })
})

watch(query, () => {
  _highlight.value = 0
})

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    _highlight.value = Math.min(_highlight.value + 1, results.value.length - 1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    _highlight.value = Math.max(_highlight.value - 1, 0)
  } else if (event.key === 'Enter') {
    const hit = results.value[_highlight.value]
    if (hit) {
      emit('select', hit)
    }
  } else if (event.key === 'Escape') {
    emit('close')
  }
}
</script>

<template>
  <div
    class="absolute top-full left-0 z-20 mt-1 w-80 max-w-[calc(100vw-1rem)] rounded-lg border border-border bg-surface shadow-xl max-[768px]:fixed max-[768px]:inset-0 max-[768px]:z-50 max-[768px]:mt-0 max-[768px]:flex max-[768px]:w-auto max-[768px]:max-w-none max-[768px]:flex-col max-[768px]:overflow-hidden max-[768px]:rounded-none max-[768px]:border-0 max-[768px]:overscroll-contain"
    data-testid="symbol-search"
    role="dialog"
    :aria-label="t('chart.symbolSearch.aria')"
  >
    <div class="flex items-center gap-2 border-b border-border px-2 py-1.5 max-[1100px]:min-h-11">
      <PhMagnifyingGlass :size="16" class="shrink-0 text-muted" aria-hidden="true" />
      <input
        ref="_input"
        v-model="query"
        data-testid="symbol-search-input"
        type="text"
        :placeholder="t('chart.symbolSearch.placeholder')"
        class="w-full bg-transparent text-body text-fg outline-none placeholder:text-muted"
        @keydown="onKeydown"
      />
      <AppButton
        :icon="PhX"
        :tooltip="t('chart.symbolSearch.close')"
        variant="ghost"
        testid="symbol-search-close"
        @click="emit('close')"
      />
    </div>
    <p v-if="error" class="px-3 py-2 text-label text-danger">{{ error }}</p>
    <p v-else-if="loading" class="px-3 py-2 text-label text-muted">
      {{ t('chart.symbolSearch.searching') }}
    </p>
    <ul
      v-else-if="results.length > 0"
      class="max-h-64 overflow-auto py-1 max-[768px]:max-h-none max-[768px]:flex-1"
    >
      <li v-for="(hit, index) in results" :key="`${hit.source}|${hit.symbolId}`">
        <button
          type="button"
          class="flex min-h-9 w-full items-center gap-2 px-3 py-1.5 text-left text-body hover:bg-surface-muted max-[1100px]:min-h-11"
          :class="index === _highlight ? 'bg-surface-muted' : ''"
          :data-testid="`symbol-result-${hit.symbolId}`"
          @click="emit('select', hit)"
          @mouseenter="_highlight = index"
        >
          <component
            :is="hit.source === 'yahoo' ? PhChartLine : PhCurrencyBtc"
            :size="16"
            class="shrink-0 text-muted"
            aria-hidden="true"
          />
          <span class="font-medium text-fg">{{ hit.symbolId }}</span>
          <span class="truncate text-label text-muted">{{ hit.label }}</span>
          <span class="ml-auto shrink-0 text-caption uppercase tracking-label text-muted">
            {{ hit.sourceName ?? sourceDisplayName(hit.source) }}
          </span>
        </button>
      </li>
    </ul>
    <p v-else-if="query.trim().length > 0" class="px-3 py-2 text-label text-muted">
      {{ t('chart.symbolSearch.noMatches') }}
    </p>
  </div>
</template>
