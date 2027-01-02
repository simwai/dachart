<script setup lang="ts">
import { PhTrophy } from '@phosphor-icons/vue'
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'

import { useAuthStore } from '../stores/auth-store'

const { t } = useI18n()
const auth = useAuthStore()

// The switch reads as the participation it controls: checked is
// the default stand (winners may challenge for Community Best
// titles), unchecked is the opt-out the account view carries.
const _participates = computed(() => auth.user?.communityBestOptOut !== true)

onMounted(() => {
  // The session's user snapshot can predate this setting; the
  // section reads the account's current stand before showing it.
  void auth.refreshMe()
})

function onToggle(event: Event): void {
  const participates = (event.target as HTMLInputElement).checked
  if (participates) {
    void auth.setCommunityBestOptOut(false)
    return
  }
  // Opting out withdraws any title the account holds, in the same
  // request — that consequence is confirmed before it happens
  // (the paper views' window.confirm pattern).
  if (!window.confirm(t('account.communityBest.optOutConfirm'))) {
    // Re-render from the account state: the checkbox snaps back
    // to the stand that is still true.
    const input = event.target as HTMLInputElement
    input.checked = true
    return
  }
  void auth.setCommunityBestOptOut(true)
}
</script>

<template>
  <section
    v-if="auth.isAuthenticated"
    class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
    data-testid="community-best-section"
    :aria-label="t('account.communityBest.ariaLabel')"
  >
    <h3 class="flex items-center gap-1.5 text-body font-semibold">
      <PhTrophy :size="16" aria-hidden="true" /> {{ t('account.communityBest.title') }}
    </h3>
    <label class="flex items-start gap-2 text-body">
      <input
        type="checkbox"
        class="mt-0.5"
        data-testid="community-best-opt-in"
        :checked="_participates"
        @change="onToggle"
      />
      <span>{{ t('account.communityBest.label') }}</span>
    </label>
    <p class="text-caption text-muted">{{ t('account.communityBest.body') }}</p>
  </section>
</template>
