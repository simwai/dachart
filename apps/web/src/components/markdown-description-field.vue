<script setup lang="ts">
// The description field of the publication editors (publish dialog
// and the publication page's own edit form): a Markdown textarea
// with a Write/Preview toggle, so an author sees the rendered text
// before it ships. Publications have their own editor — this field
// is deliberately not the Pine editor. The preview renders through
// the same safe renderer as the publication page itself.
import { PhEye, PhPencilSimple } from '@phosphor-icons/vue'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { ANALYTICS_EVENT, trackAnalyticsEvent } from '../analytics'
import AppButton from './app-button.vue'
import MarkdownContent from './markdown-content.vue'

interface Props {
  modelValue: string
  surface: 'publish' | 'edit'
  rows?: number | undefined
  maxlength?: number | undefined
  testid: string
}

const props = withDefaults(defineProps<Props>(), { rows: 4, maxlength: 4000 })

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const { t } = useI18n()

const _preview = ref(false)

function onToggle(preview: boolean): void {
  if (_preview.value === preview) {
    return
  }
  _preview.value = preview
  if (preview) {
    trackAnalyticsEvent(ANALYTICS_EVENT.publicationPreviewToggled, { surface: props.surface })
  }
}

function onInput(event: Event): void {
  emit('update:modelValue', (event.target as HTMLTextAreaElement).value)
}
</script>

<template>
  <div class="flex flex-col gap-1">
    <div class="flex items-center gap-1">
      <AppButton
        :icon="PhPencilSimple"
        :label="t('community.descriptionWrite')"
        variant="ghost"
        :active="!_preview"
        :testid="`${props.testid}-write`"
        @click="onToggle(false)"
      />
      <AppButton
        :icon="PhEye"
        :label="t('community.descriptionPreview')"
        variant="ghost"
        :active="_preview"
        :testid="`${props.testid}-preview`"
        @click="onToggle(true)"
      />
    </div>
    <textarea
      v-if="!_preview"
      :value="props.modelValue"
      class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg"
      :rows="props.rows"
      :maxlength="props.maxlength"
      :data-testid="props.testid"
      @input="onInput"
    />
    <div
      v-else
      class="min-h-24 rounded-md border border-border bg-surface-muted px-2 py-1.5"
      :data-testid="`${props.testid}-preview-pane`"
    >
      <MarkdownContent :source="props.modelValue" />
    </div>
    <p class="text-caption text-muted">{{ t('community.descriptionMarkdownHint') }}</p>
  </div>
</template>
