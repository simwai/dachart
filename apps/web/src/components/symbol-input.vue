<script setup lang="ts">
import { ref } from 'vue'

import { type SymbolHit } from '@dachart/shared/symbol-hit.js'

import { useSymbolSearch } from '../composables/use-symbol-search'
import { useAuthStore } from '../stores/auth-store'

interface Props {
  value: string
  testid?: string | undefined
  placeholder?: string | undefined
  /** Read-only rendering: the field cannot be edited or opened.
   * The settings sheet passes it while an optimisation job's live
   * preview owns the instance's settings. */
  disabled?: boolean | undefined
}

const props = defineProps<Props>()

const emit = defineEmits<{ change: [value: string] }>()

const auth = useAuthStore()
const search = useSymbolSearch(() => auth.accessToken)

const _open = ref(false)
const _text = ref<string | undefined>(undefined)

// The field shows the committed value until the user types; typing
// switches it to the search text, and picking a hit (or blurring
// without a pick) commits / restores accordingly.
function shownText(): string {
  return _text.value ?? props.value
}

function onType(event: Event): void {
  const raw = (event.target as HTMLInputElement).value
  _text.value = raw
  search.query.value = raw
  _open.value = true
}

function onPick(hit: SymbolHit): void {
  _text.value = undefined
  _open.value = false
  emit('change', hit.symbolId)
}

function onBlur(): void {
  // A free-typed symbol is a legitimate value too (the engine keys
  // host data by the exact spelling), so blur commits the text;
  // only an untouched field restores silently.
  if (_text.value !== undefined && _text.value !== props.value) {
    emit('change', _text.value)
  }
  _text.value = undefined
  _open.value = false
}
</script>

<template>
  <div class="relative w-44 shrink-0 max-[768px]:w-full">
    <input
      type="text"
      class="w-full rounded-md border border-border bg-surface-muted px-1.5 py-1 text-body text-fg"
      :value="shownText()"
      :placeholder="props.placeholder"
      :disabled="props.disabled"
      :data-testid="props.testid"
      @input="onType"
      @focus="_open = true"
      @blur="onBlur"
    />
    <ul
      v-if="_open && search.results.value.length > 0"
      class="absolute right-0 z-10 mt-1 max-h-48 w-64 overflow-auto rounded-md border border-border bg-surface shadow-lg"
    >
      <li v-for="hit in search.results.value" :key="`${hit.source}:${hit.symbolId}`">
        <button
          type="button"
          class="flex w-full flex-col px-2 py-1 text-left hover:bg-surface-muted"
          @mousedown.prevent="onPick(hit)"
        >
          <span class="text-body text-fg">{{ hit.symbolId }}</span>
          <span class="text-caption text-muted">{{ hit.label }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>
