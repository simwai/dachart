<script setup lang="ts">
import { PhBookOpen, PhX } from '@phosphor-icons/vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import guideDe from '../../../../user-guide/user-guide.de.md?raw'
import guideEn from '../../../../user-guide/user-guide.en.md?raw'
import AppButton from '../components/app-button.vue'
import { renderGuideMarkdown } from '../utils/docs/docs-render'

import 'katex/dist/katex.min.css'

const emit = defineEmits<{ close: [] }>()

const { t, locale } = useI18n()

// The markdown files under user-guide/ are the only copy of the guide: the
// page renders the file for the active language, so the repository
// text and the in-app text cannot drift apart.
// v-html below is safe by construction: the content is DaChart's own
// bundled guide markdown and docs-render escapes it before adding tags.
const _guideHtml = computed(() => renderGuideMarkdown(locale.value === 'de' ? guideDe : guideEn))
</script>

<template>
  <section
    class="fixed inset-0 z-50 overflow-y-auto bg-app p-3"
    data-testid="docs-view"
    :aria-label="t('chart.header.documentation')"
  >
    <div class="mx-auto flex w-full max-w-3xl flex-col gap-3">
      <header class="flex min-h-11 items-center gap-2">
        <PhBookOpen :size="20" aria-hidden="true" class="text-accent" />
        <h2 class="text-title font-semibold">{{ t('chart.header.documentation') }}</h2>
        <span class="flex-1" />
        <AppButton
          :icon="PhX"
          :tooltip="t('common.close')"
          testid="docs-close"
          @click="emit('close')"
        />
      </header>
      <!-- eslint-disable vue/no-v-html -- content is DaChart's own bundled guide, escaped by docs-render -->
      <article class="docs-body" v-html="_guideHtml" />
      <!-- eslint-enable vue/no-v-html -->
    </div>
  </section>
</template>

<style scoped>
/* The renderer emits bare elements, so the guide's typography lives
   here: one readable column, headings as the only structure. */
.docs-body {
  font-size: var(--text-body);
  line-height: 1.65;
  color: var(--color-fg, inherit);
  padding-bottom: 3rem;
}

.docs-body :deep(h1) {
  font-size: var(--text-display);
  font-weight: 600;
  margin: 0.5rem 0 0.75rem;
}

.docs-body :deep(h2) {
  font-size: var(--text-title);
  font-weight: 600;
  margin: 1.75rem 0 0.5rem;
}

.docs-body :deep(h3) {
  font-size: var(--text-body);
  font-weight: 600;
  margin: 1.25rem 0 0.4rem;
}

.docs-body :deep(p) {
  margin: 0.4rem 0;
}

.docs-body :deep(ul),
.docs-body :deep(ol) {
  margin: 0.4rem 0;
  padding-left: 1.25rem;
}

.docs-body :deep(ul) {
  list-style: disc;
}

.docs-body :deep(ol) {
  list-style: decimal;
}

.docs-body :deep(li) {
  margin: 0.3rem 0;
}

.docs-body :deep(code) {
  font-family: var(--font-mono);
  font-size: var(--text-label);
  background: var(--color-surface-muted, rgba(127, 127, 127, 0.15));
  border-radius: 4px;
  padding: 0.05rem 0.3rem;
}

.docs-body :deep(strong) {
  font-weight: 600;
}

/* Typeset formulas (the STERN definition): each line scrolls
   sideways inside its own row on a narrow screen instead of
   stretching the page, and KaTeX's display margins are tightened
   to the guide's paragraph rhythm. Left alignment keeps the start
   of a wide formula reachable, where centred overflow would clip
   it on the left. */
.docs-body :deep(.guide-math) {
  margin: 0.6rem 0;
}

.docs-body :deep(.guide-math-line) {
  overflow-x: auto;
}

.docs-body :deep(.guide-math-line .katex-display) {
  margin: 0.25em 0;
  text-align: left;
}
</style>
