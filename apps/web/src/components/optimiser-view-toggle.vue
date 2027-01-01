<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { OPTIMISER_VIEWS } from '../optimiser-view'
import { useSettingsStore } from '../stores/settings-store'

const { t } = useI18n()
const settings = useSettingsStore()
</script>

<template>
  <!-- The toggle only switches which surface is visible; both views
       stay under the one panel mount, because unmounting the panel
       subtree on a view switch would replay the remount burst the
       freeze fix removed. -->
  <div
    class="flex shrink-0 gap-1"
    role="group"
    :aria-label="t('tester.optimiserView.label')"
    data-testid="optimiser-view-toggle"
  >
    <button
      v-for="view in OPTIMISER_VIEWS"
      :key="view"
      type="button"
      class="flex min-h-8 items-center rounded border px-2 py-1 text-label outline-none focus:border-accent"
      :class="
        settings.optimiserView === view
          ? 'border-accent bg-surface-muted text-fg'
          : 'border-border text-muted'
      "
      :data-testid="`optimiser-view-${view}`"
      :aria-pressed="settings.optimiserView === view"
      @click="settings.setOptimiserView(view)"
    >
      {{ t(`tester.optimiserView.${view}`) }}
    </button>
  </div>
</template>
