<script setup lang="ts">
// Symbol search overlay: one input, results from both universes (Bybit
// perpetuals + Yahoo listings), full keyboard operation (arrows, Enter,
// Escape). Rendered absolutely; the parent wraps it in a relative box.

import { PhChartLine, PhCurrencyBtc, PhMagnifyingGlass, PhX } from "@phosphor-icons/vue";
import { nextTick, onMounted, ref, watch } from "vue";

import type { SymbolHit } from "../../shared/api-types.js";
import { useSymbolSearch } from "../composables/use-symbol-search";
import { useAuthStore } from "../stores/auth-store";
import AppButton from "./app-button.vue";

const emit = defineEmits<{ select: [hit: SymbolHit]; close: [] }>();

const auth = useAuthStore();
const { query, results, loading, error } = useSymbolSearch(() => auth.accessToken);

const _highlight = ref(0);
const _input = ref<HTMLInputElement | undefined>(undefined);

onMounted(() => {
  void nextTick(() => {
    _input.value?.focus();
  });
});

watch(query, () => {
  _highlight.value = 0;
});

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "ArrowDown") {
    event.preventDefault();
    _highlight.value = Math.min(_highlight.value + 1, results.value.length - 1);
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    _highlight.value = Math.max(_highlight.value - 1, 0);
  } else if (event.key === "Enter") {
    const hit = results.value[_highlight.value];
    if (hit) {
      emit("select", hit);
    }
  } else if (event.key === "Escape") {
    emit("close");
  }
}
</script>

<template>
  <div
    class="absolute left-0 top-full z-20 mt-1 w-80 rounded-lg border border-border bg-surface shadow-xl"
    data-testid="symbol-search"
  >
    <div class="flex items-center gap-2 border-b border-border px-2 py-1.5">
      <PhMagnifyingGlass :size="16" class="shrink-0 text-muted" aria-hidden="true" />
      <input
        ref="_input"
        v-model="query"
        data-testid="symbol-search-input"
        type="text"
        placeholder="Symbol or name…"
        class="w-full bg-transparent text-sm text-fg outline-none placeholder:text-muted"
        @keydown="onKeydown"
      />
      <AppButton
        :icon="PhX"
        tooltip="Close search"
        variant="ghost"
        testid="symbol-search-close"
        @click="emit('close')"
      />
    </div>
    <p v-if="error" class="px-3 py-2 text-xs text-danger">{{ error }}</p>
    <p v-else-if="loading" class="px-3 py-2 text-xs text-muted">Searching…</p>
    <ul v-else-if="results.length > 0" class="max-h-64 overflow-auto py-1">
      <li v-for="(hit, index) in results" :key="`${hit.source}|${hit.symbolId}`">
        <button
          type="button"
          class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-surface-muted"
          :class="index === _highlight ? 'bg-surface-muted' : ''"
          :data-testid="`symbol-result-${hit.symbolId}`"
          @click="emit('select', hit)"
          @mouseenter="_highlight = index"
        >
          <component
            :is="hit.source === 'bybit' ? PhCurrencyBtc : PhChartLine"
            :size="16"
            class="shrink-0 text-muted"
            aria-hidden="true"
          />
          <span class="font-medium text-fg">{{ hit.symbolId }}</span>
          <span class="truncate text-xs text-muted">{{ hit.label }}</span>
          <span class="ml-auto shrink-0 text-[11px] uppercase tracking-wide text-muted">
            {{ hit.source === "bybit" ? "Bybit" : "Yahoo" }}
          </span>
        </button>
      </li>
    </ul>
    <p v-else-if="query.trim().length > 0" class="px-3 py-2 text-xs text-muted">No matches</p>
  </div>
</template>
