<script setup lang="ts">
// The community rules, modelled on TradingView's house rules for
// published scripts: credit the original author, a port must be a
// real improvement, and published means open source. Short enough to
// read before publishing, which is the point.
import { useI18n } from 'vue-i18n'

import LibraryShell from '../components/library-shell.vue'

const { t } = useI18n()

const SECTIONS = [
  { title: 'community.rules.creditTitle', body: 'community.rules.creditBody' },
  { title: 'community.rules.improvementTitle', body: 'community.rules.improvementBody' },
  { title: 'community.rules.openSourceTitle', body: 'community.rules.openSourceBody' },
  { title: 'community.rules.conductTitle', body: 'community.rules.conductBody' },
] as const
</script>

<template>
  <LibraryShell>
    <h1 class="text-title font-semibold">{{ t('community.rulesTitle') }}</h1>
    <p class="text-body">{{ t('community.rules.intro') }}</p>
    <section v-for="section in SECTIONS" :key="section.title" class="flex flex-col gap-1">
      <h2 class="text-title font-medium">{{ t(section.title) }}</h2>
      <p class="text-body text-muted">{{ t(section.body) }}</p>
    </section>
  </LibraryShell>
</template>
