<script setup lang="ts">
// The read-only source view for a publication page: the published
// Pine source with the editor's own syntax highlighting (the same
// lossless tokenizer the code editor renders) and a copy button —
// reading code, not editing it. The editor stays out of the public
// page; a reader who wants to change the code forks it from the
// page's explicit editor action.
import { PhCheck, PhCopy } from '@phosphor-icons/vue'
import { computed, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { CATPPUCCIN_MOCHA } from '../pine/editor-themes'
import { tokenizePine } from '../pine/pine-highlight'
import AppButton from './app-button.vue'

interface Props {
  source: string
}

const props = defineProps<Props>()

const { t } = useI18n()

const _copied = ref(false)
let _copiedTimer: ReturnType<typeof setTimeout> | undefined

const _segments = computed(() => tokenizePine(props.source))

function tokenColor(kind: string): string {
  const tokens = CATPPUCCIN_MOCHA.tokens
  return (tokens[kind as keyof typeof tokens] ?? tokens.plain).color
}

async function onCopy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.source)
  } catch {
    // Clipboard can be unavailable (permissions, insecure context);
    // the source stays selectable in the block, so a failed copy
    // leaves the reader no worse off and shows no false success.
    return
  }
  _copied.value = true
  if (_copiedTimer !== undefined) {
    clearTimeout(_copiedTimer)
  }
  _copiedTimer = setTimeout(() => {
    _copied.value = false
  }, 2000)
}

onUnmounted(() => {
  if (_copiedTimer !== undefined) {
    clearTimeout(_copiedTimer)
  }
})
</script>

<template>
  <div class="relative">
    <pre
      class="max-h-96 overflow-auto rounded-md border border-border bg-surface p-3 font-mono text-caption whitespace-pre"
      data-testid="script-source"
    ><code><span
          v-for="(segment, index) in _segments"
          :key="index"
          :style="{ color: tokenColor(segment.kind) }"
          >{{ segment.text }}</span
        ></code></pre>
    <div class="absolute top-2 right-2">
      <AppButton
        :icon="_copied ? PhCheck : PhCopy"
        :tooltip="_copied ? t('community.copiedSource') : t('community.copySource')"
        testid="source-copy"
        @click="onCopy"
      />
    </div>
  </div>
</template>
