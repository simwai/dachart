<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { useSettingsStore } from '../stores/settings-store'
import { TABLE_DENSITIES } from '../table-density'

const { t } = useI18n()
const settings = useSettingsStore()
</script>

<template>
  <!-- One density choice serves every data table in the app, so the
       toggle reads and writes the settings store instead of owning
       state: flipping it beside one table flips them all, and the
       choice survives a reload. -->
  <div
    class="flex shrink-0 gap-1"
    role="group"
    :aria-label="t('tester.density.label')"
    data-testid="density-toggle"
  >
    <button
      v-for="density in TABLE_DENSITIES"
      :key="density"
      type="button"
      class="flex min-h-8 items-center rounded border px-2 py-1 text-label outline-none focus:border-accent"
      :class="
        settings.tableDensity === density
          ? 'border-accent bg-surface-muted text-fg'
          : 'border-border text-muted'
      "
      :data-testid="`density-${density}`"
      :aria-pressed="settings.tableDensity === density"
      @click="settings.setTableDensity(density)"
    >
      {{ t(`tester.density.${density}`) }}
    </button>
  </div>
</template>
