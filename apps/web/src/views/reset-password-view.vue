<script setup lang="ts">
import { PhKey, PhSignIn } from '@phosphor-icons/vue'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import brandMarkUrl from '../assets/dachart-mark.svg'
import AppButton from '../components/app-button.vue'
import { useAuthStore } from '../stores/auth-store'

const { t } = useI18n()
const auth = useAuthStore()

const _token = new URLSearchParams(window.location.search).get('token') ?? ''
const _password = ref('')
const _confirmation = ref('')
const _mismatch = ref(false)
const _done = ref(false)

async function submit(): Promise<void> {
  _mismatch.value = _password.value !== _confirmation.value
  if (_mismatch.value) {
    return
  }
  _done.value = await auth.confirmPasswordReset(_token, _password.value)
}

function backToSignIn(): void {
  window.location.assign('/')
}
</script>

<template>
  <main class="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center gap-3 p-4">
    <div class="flex items-center gap-2">
      <img :src="brandMarkUrl" alt="" class="h-7 w-auto" />
      <h1 class="text-display font-semibold tracking-display">DaChart</h1>
    </div>
    <p class="text-body text-muted">{{ t('auth.reset.title') }}</p>
    <div
      class="flex flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-4"
    >
      <template v-if="_done">
        <p class="text-body text-muted" role="status">
          {{ t('auth.reset.doneMessage') }}
        </p>
        <AppButton
          :icon="PhSignIn"
          :label="t('auth.login.signIn')"
          variant="primary"
          testid="reset-done-sign-in"
          @click="backToSignIn"
        />
      </template>
      <form v-else class="flex flex-col gap-2" @submit.prevent="submit">
        <label class="flex flex-col gap-1 text-body text-muted">
          {{ t('auth.reset.newPassword') }}
          <input
            v-model="_password"
            type="password"
            required
            minlength="10"
            autocomplete="new-password"
            class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg outline-none focus:border-accent"
            data-testid="reset-password"
          />
        </label>
        <label class="flex flex-col gap-1 text-body text-muted">
          {{ t('auth.reset.repeatPassword') }}
          <input
            v-model="_confirmation"
            type="password"
            required
            minlength="10"
            autocomplete="new-password"
            class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg outline-none focus:border-accent"
            data-testid="reset-password-confirm"
          />
        </label>
        <p v-if="_mismatch" class="text-body text-danger" role="alert">
          {{ t('auth.reset.mismatch') }}
        </p>
        <p v-else-if="auth.error" class="text-body text-danger" role="alert">{{ auth.error }}</p>
        <AppButton
          :icon="PhKey"
          :label="t('auth.reset.setPassword')"
          variant="primary"
          type="submit"
          :disabled="auth.busy"
          testid="reset-submit"
        />
      </form>
    </div>
  </main>
</template>
