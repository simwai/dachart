<script setup lang="ts">
import { PhClock, PhFloppyDisk, PhUserPlus, PhX } from '@phosphor-icons/vue'
import { onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'

import AppButton from './app-button.vue'

const { t } = useI18n()

const emit = defineEmits<{ signup: []; dismiss: [] }>()

// Escape is a dismissal like any other: the store has already marked
// the modal seen, so leaving by keyboard never brings it back.
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    emit('dismiss')
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <!-- The one-time guest sign-up modal: it opens once, after the
       fifth finished backtest, centred over the app with a backdrop.
       Every way out (close button, backdrop, Not now, Escape) is a
       dismissal the store remembers, so it never opens twice. -->
  <section
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
    data-testid="guest-signup-modal"
    role="dialog"
    :aria-label="t('account.guestModalTitle')"
    @click.self="emit('dismiss')"
  >
    <div
      class="flex w-full max-w-md flex-col gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-lg"
    >
      <div class="flex items-center gap-2">
        <PhFloppyDisk :size="18" aria-hidden="true" class="text-accent" />
        <h2 class="flex-1 text-body font-semibold">{{ t('account.guestModalTitle') }}</h2>
        <AppButton
          :icon="PhX"
          :tooltip="t('account.guestModalClose')"
          variant="ghost"
          testid="guest-signup-modal-close"
          @click="emit('dismiss')"
        />
      </div>
      <p class="text-body text-muted">{{ t('account.guestModalBody') }}</p>
      <div class="flex items-center gap-2">
        <AppButton
          :icon="PhUserPlus"
          :label="t('account.guestModalSignUp')"
          variant="primary"
          testid="guest-signup-modal-signup"
          @click="emit('signup')"
        />
        <AppButton
          :icon="PhClock"
          :label="t('account.guestModalDismiss')"
          variant="ghost"
          testid="guest-signup-modal-dismiss"
          @click="emit('dismiss')"
        />
      </div>
    </div>
  </section>
</template>
