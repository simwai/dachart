<script setup lang="ts">
// A publication description rendered as Markdown. The HTML comes
// from renderMarkdown, which escapes raw HTML by construction
// (markdown-it with html: false plus its link validation), so the
// v-html below can only ever carry the renderer's own elements.
import { computed } from 'vue'

import { renderMarkdown } from '../community/render-markdown'

interface Props {
  source: string
}

const props = defineProps<Props>()

const _html = computed(() => renderMarkdown(props.source))
</script>

<template>
  <!-- eslint-disable vue/no-v-html -- the renderer escapes raw HTML by construction; see render-markdown.ts -->
  <div class="markdown-body text-body" data-testid="markdown-content" v-html="_html" />
</template>

<style scoped>
.markdown-body :deep(p) {
  margin: 0 0 0.75rem;
}

.markdown-body :deep(p:last-child) {
  margin-bottom: 0;
}

.markdown-body :deep(h1),
.markdown-body :deep(h2),
.markdown-body :deep(h3),
.markdown-body :deep(h4) {
  font-weight: 600;
  line-height: 1.3;
  margin: 1rem 0 0.5rem;
}

.markdown-body :deep(h1) {
  font-size: 1.35rem;
}

.markdown-body :deep(h2) {
  font-size: 1.2rem;
}

.markdown-body :deep(h3) {
  font-size: 1.05rem;
}

.markdown-body :deep(ul),
.markdown-body :deep(ol) {
  margin: 0 0 0.75rem;
  padding-left: 1.4rem;
}

.markdown-body :deep(ul) {
  list-style: disc;
}

.markdown-body :deep(ol) {
  list-style: decimal;
}

.markdown-body :deep(li) {
  margin: 0.15rem 0;
}

.markdown-body :deep(a) {
  color: var(--color-accent, inherit);
  text-decoration: underline;
}

.markdown-body :deep(code) {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.85em;
  background: var(--color-surface-muted, transparent);
  border-radius: 0.25rem;
  padding: 0.1rem 0.3rem;
}

.markdown-body :deep(pre) {
  background: var(--color-surface-muted, transparent);
  border: 1px solid var(--color-border, transparent);
  border-radius: 0.375rem;
  margin: 0 0 0.75rem;
  overflow-x: auto;
  padding: 0.6rem 0.8rem;
}

.markdown-body :deep(pre code) {
  background: transparent;
  padding: 0;
}

.markdown-body :deep(blockquote) {
  border-left: 3px solid var(--color-border, currentColor);
  margin: 0 0 0.75rem;
  padding-left: 0.8rem;
  opacity: 0.85;
}

.markdown-body :deep(table) {
  border-collapse: collapse;
  display: block;
  margin: 0 0 0.75rem;
  overflow-x: auto;
}

.markdown-body :deep(th),
.markdown-body :deep(td) {
  border: 1px solid var(--color-border, currentColor);
  padding: 0.3rem 0.6rem;
  text-align: left;
}

.markdown-body :deep(hr) {
  border: none;
  border-top: 1px solid var(--color-border, currentColor);
  margin: 1rem 0;
}

.markdown-body :deep(img) {
  max-width: 100%;
}
</style>
