<script setup lang="ts">
// Publish one of the caller's own scripts to the library, or update
// its publication. Two call sites bind it differently: the library
// page picks a saved script from the dropdown, while the Pine editor
// binds the dialog to the script on screen (no dropdown — that
// script, already saved, is what publishes). A script that already
// has a publication switches the dialog to update mode: a release
// note is all it asks, because the new source is the editor's
// current version by definition. The form states the deal in place:
// public, open source, ports credited — the rules page carries the
// long version.
import { PhUploadSimple, PhX } from '@phosphor-icons/vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { type PublicationView } from '@dachart/shared/publication-view.interface.js'
import { usePineStore } from '../stores/pine-store'
import AppButton from './app-button.vue'
import MarkdownDescriptionField from './markdown-description-field.vue'

interface Props {
  scriptId?: string | undefined
  scriptName?: string | undefined
  publication?: PublicationView | undefined
}

const props = defineProps<Props>()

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
  update: [body: { publicationId: string; releaseNote: string }]
}>()

const { t } = useI18n()
const pine = usePineStore()

const _scriptId = ref<string>(props.scriptId ?? '')
const _title = ref(props.scriptName ?? '')
const _description = ref('')
const _symbols = ref('')
const _licenceNote = ref('Mozilla Public License 2.0')
const _originalAuthor = ref('')
const _releaseNote = ref('')

const _updateMode = computed(() => props.publication !== undefined)

const _canSubmit = computed(() =>
  _updateMode.value
    ? _releaseNote.value.trim() !== ''
    : _scriptId.value !== '' &&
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
  if (_updateMode.value && props.publication !== undefined) {
    emit('update', {
      publicationId: props.publication.id,
      releaseNote: _releaseNote.value.trim(),
    })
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
        <h2 class="flex-1 text-title font-semibold">
          {{ t(_updateMode ? 'community.updateTitle' : 'community.publishTitle') }}
        </h2>
        <AppButton
          :icon="PhX"
          :tooltip="t('community.backToChart')"
          testid="publish-close"
          @click="emit('close')"
        />
      </div>
      <template v-if="_updateMode && publication">
        <p class="text-body font-medium">{{ publication.title }}</p>
        <p class="text-body text-muted">{{ t('community.updateHint') }}</p>
        <label class="flex flex-col gap-1 text-body">
          {{ t('community.updateNote') }}
          <textarea
            v-model="_releaseNote"
            class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg"
            rows="3"
            maxlength="1000"
            data-testid="publish-release-note"
          />
        </label>
        <AppButton
          :icon="PhUploadSimple"
          :label="t('community.updateSubmit')"
          variant="primary"
          type="submit"
          :disabled="!_canSubmit"
          testid="publish-submit"
        />
      </template>
      <template v-else>
        <p class="text-body text-muted">{{ t('community.publishRulesHint') }}</p>
        <p v-if="scriptId !== undefined" class="flex flex-col gap-1 text-body">
          {{ t('community.publishScript') }}
          <span class="font-medium" data-testid="publish-bound-script">{{ scriptName }}</span>
        </p>
        <label v-else class="flex flex-col gap-1 text-body">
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
        <div class="flex flex-col gap-1 text-body">
          <span>{{ t('community.publishDescription') }}</span>
          <MarkdownDescriptionField
            v-model="_description"
            surface="publish"
            :rows="4"
            :maxlength="4000"
            testid="publish-description"
          />
        </div>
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
      </template>
    </form>
  </div>
</template>
