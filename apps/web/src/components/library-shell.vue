<script setup lang="ts">
// The frame every library surface shares: brand, a way back to the
// chart, the rules link, and the signed-in reader's account name.
// The library is a public surface like a share page — it renders
// signed out, and only its write actions ask for an account.
import { PhArrowLeft } from '@phosphor-icons/vue'
import { useI18n } from 'vue-i18n'

import brandMarkUrl from '../assets/dachart-mark.svg'
import { libraryHref } from '../api/community-client'
import { useAuthStore } from '../stores/auth-store'
import AppButton from './app-button.vue'

const { t } = useI18n()
const auth = useAuthStore()

function goToChart(): void {
  window.location.href = window.location.pathname.startsWith('/app/') ? '/app/' : '/'
}
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-bg text-fg" data-testid="library-shell">
    <header class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-3 py-2">
      <span class="flex items-center gap-2" aria-label="DaChart">
        <img :src="brandMarkUrl" alt="" class="h-5 w-auto shrink-0" />
        <span class="text-title font-semibold tracking-display">DaChart</span>
      </span>
      <span class="text-body text-muted">{{ t('community.title') }}</span>
      <span class="flex-1" />
      <span v-if="auth.user" class="max-w-44 truncate text-label text-muted">
        {{ auth.user.email }}
      </span>
      <a class="text-body text-muted hover:text-accent" :href="libraryHref('/rules')">
        {{ t('community.rulesLink') }}
      </a>
      <AppButton
        :icon="PhArrowLeft"
        :label="t('community.backToChart')"
        testid="library-back"
        @click="goToChart()"
      />
    </header>
    <main class="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-4">
      <slot />
    </main>
  </div>
</template>
