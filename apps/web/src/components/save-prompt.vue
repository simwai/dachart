<script setup lang="ts">
import { PhClock, PhUserPlus, PhX } from '@phosphor-icons/vue'
import { useI18n } from 'vue-i18n'

import AppButton from './app-button.vue'

const { t } = useI18n()

const emit = defineEmits<{ signup: []; dismiss: [] }>()
</script>

<template>
  <!-- The moment-of-save sign-up prompt: it floats over the app and
       never blocks it — the chart, the editor and the save that
       raised it all stay usable, and dismissing it is one tap. On a
       phone it spans the width above the tab bar, because the bar's
       taps are the bar's own and a card lying over it swallows
       them; on wider screens it sits in the bottom-right corner. -->
  <section
    class="fixed bottom-2 z-50 flex flex-col gap-2 rounded-md border border-border bg-surface p-3 shadow-lg max-[768px]:inset-x-2 max-[768px]:bottom-[calc(var(--phone-tab-bar-reserve)+0.5rem)] min-[769px]:right-3 min-[769px]:bottom-3 min-[769px]:w-96"
    data-testid="save-prompt"
    :aria-label="t('account.savePromptTitle')"
  >
    <div class="flex items-start gap-2">
      <p class="min-w-0 flex-1 text-body font-semibold">{{ t('account.savePromptTitle') }}</p>
      <AppButton
        :icon="PhX"
        :tooltip="t('account.savePromptDismiss')"
        variant="ghost"
        testid="save-prompt-close"
        @click="emit('dismiss')"
      />
    </div>
    <p class="text-body text-muted">{{ t('account.savePromptBody') }}</p>
    <div class="flex items-center gap-2">
      <AppButton
        :icon="PhUserPlus"
        :label="t('account.savePromptSignUp')"
        variant="primary"
        testid="save-prompt-signup"
        @click="emit('signup')"
      />
      <AppButton
        :icon="PhClock"
        :label="t('account.savePromptDismiss')"
        variant="ghost"
        testid="save-prompt-dismiss"
        @click="emit('dismiss')"
      />
    </div>
  </section>
</template>
