<script setup lang="ts">
// Publish one of the caller's own saved scripts to the library. The
// form states the deal in place: public, open source, ports credited
// — the rules page carries the long version.
import { PhUploadSimple, PhX } from '@phosphor-icons/vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { usePineStore } from '../stores/pine-store'
import AppButton from './app-button.vue'

const emit = defineEmits<{
  close: []
  publish: [
    body: {
      scriptId: string
      title: string
      description: string
      symbols: string[]
      licenceNote: string
      originalAuthor?: string
    },
  ]
}>()

const { t } = useI18n()
const pine = usePineStore()

const _scriptId = ref<string>('')
const _title = ref('')
const _description = ref('')
const _symbols = ref('')
const _licenceNote = ref('Mozilla Public License 2.0')
const _originalAuthor = ref('')

const _canSubmit = computed(
  () =>
    _scriptId.value !== '' &&
    _title.value.trim() !== '' &&
    _description.value.trim() !== '' &&
    _licenceNote.value.trim() !== '',
)

function onSelectScript(): void {
  const script = pine.scripts.find((entry) => entry.id === _scriptId.value)
  if (script !== undefined && _title.value.trim() === '') {
    _title.value = script.name
  }
}

function onSubmit(): void {
  if (!_canSubmit.value) {
    return
  }
  const symbols = _symbols.value
    .split(',')
    .map((symbol) => symbol.trim())
    .filter((symbol) => symbol !== '')
    .slice(0, 5)
  emit('publish', {
    scriptId: _scriptId.value,
    title: _title.value.trim(),
    description: _description.value.trim(),
    symbols,
    licenceNote: _licenceNote.value.trim(),
    ...(_originalAuthor.value.trim() !== ''
      ? { originalAuthor: _originalAuthor.value.trim() }
      : {}),
  })
}
</script>

<template>
  <div
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
    data-testid="publish-dialog"
  >
    <form
      class="flex max-h-full w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-md border border-border bg-surface p-4"
      @submit.prevent="onSubmit"
    >
      <div class="flex items-center gap-2">
        <h2 class="flex-1 text-title font-semibold">{{ t('community.publishTitle') }}</h2>
        <AppButton
          :icon="PhX"
          :tooltip="t('community.backToChart')"
          testid="publish-close"
          @click="emit('close')"
        />
      </div>
      <p class="text-body text-muted">{{ t('community.publishRulesHint') }}</p>
      <label class="flex flex-col gap-1 text-body">
        {{ t('community.publishScript') }}
        <select
          v-model="_scriptId"
          class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg"
          data-testid="publish-script"
          @change="onSelectScript"
        >
          <option value="" disabled>—</option>
          <option v-for="script in pine.scripts" :key="script.id" :value="script.id">
            {{ script.name }}
          </option>
        </select>
      </label>
      <label class="flex flex-col gap-1 text-body">
        {{ t('community.publishName') }}
        <input
          v-model="_title"
          class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg"
          maxlength="120"
          data-testid="publish-title"
        />
      </label>
      <label class="flex flex-col gap-1 text-body">
        {{ t('community.publishDescription') }}
        <textarea
          v-model="_description"
          class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg"
          rows="4"
          maxlength="4000"
          data-testid="publish-description"
        />
      </label>
      <label class="flex flex-col gap-1 text-body">
        {{ t('community.publishSymbols') }}
        <input
          v-model="_symbols"
          class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg"
          placeholder="BINANCE:BTCUSDT"
          data-testid="publish-symbols"
        />
      </label>
      <label class="flex flex-col gap-1 text-body">
        {{ t('community.publishLicence') }}
        <input
          v-model="_licenceNote"
          class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg"
          maxlength="300"
          data-testid="publish-licence"
        />
      </label>
      <label class="flex flex-col gap-1 text-body">
        {{ t('community.publishOriginalAuthor') }}
        <input
          v-model="_originalAuthor"
          class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg"
          maxlength="120"
          data-testid="publish-author"
        />
      </label>
      <AppButton
        :icon="PhUploadSimple"
        :label="t('community.publishSubmit')"
        variant="primary"
        type="submit"
        :disabled="!_canSubmit"
        testid="publish-submit"
      />
    </form>
  </div>
</template>
