<script setup lang="ts">
import { PhArrowLeft, PhChatText, PhKey, PhSignIn, PhUserPlus } from "@phosphor-icons/vue"
import { ref } from "vue"
import { useI18n } from "vue-i18n"

import brandMarkUrl from "../assets/dachart-mark.svg"
import AppButton from "../components/app-button.vue"
import FeedbackDialog from "../components/feedback-dialog.vue"
import { useAuthStore } from "../stores/auth-store"

const { t } = useI18n()
const auth = useAuthStore()

const _email = ref("")
const _password = ref("")
const _mode = ref<"sign-in" | "register" | "forgot">(auth.authScreenMode)
const _resetRequested = ref(false)
const _feedbackOpen = ref(false)

async function submit(): Promise<void> {
  if (_mode.value === "sign-in") {
    await auth.login(_email.value, _password.value)
  } else if (_mode.value === "register") {
    await auth.register(_email.value, _password.value)
  } else {
    _resetRequested.value = await auth.requestPasswordReset(_email.value)
  }
}

function toggleMode(): void {
  _mode.value = _mode.value === "sign-in" ? "register" : "sign-in"
  _resetRequested.value = false
}

function openForgot(): void {
  _mode.value = "forgot"
  _resetRequested.value = false
}

function backToSignIn(): void {
  _mode.value = "sign-in"
  _resetRequested.value = false
}
</script>

<template>
  <main class="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center gap-3 p-4">
    <div class="flex items-center gap-2">
      <img :src="brandMarkUrl" alt="" class="h-7 w-auto" />
      <h1 class="text-display font-semibold tracking-display">DaChart</h1>
    </div>
    <p class="text-body text-muted">
      {{
        _mode === "sign-in"
          ? t("auth.login.signInSubtitle")
          : _mode === "register"
            ? t("auth.login.registerSubtitle")
            : t("auth.login.forgotSubtitle")
      }}
    </p>
    <p v-if="_mode === 'register' && auth.authScreenRequested" class="text-body text-muted">
      {{ t("auth.login.guestWorkNote") }}
    </p>
    <form
      class="flex flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-4"
      @submit.prevent="submit"
    >
      <template v-if="_mode === 'forgot' && _resetRequested">
        <p class="text-body text-muted" role="status">
          {{ t("auth.login.resetRequested") }}
        </p>
        <AppButton
          :icon="PhSignIn"
          :label="t('auth.login.backToSignIn')"
          variant="primary"
          testid="forgot-back"
          @click="backToSignIn"
        />
      </template>
      <template v-else>
        <label class="flex flex-col gap-1 text-body text-muted">
          {{ t("auth.login.email") }}
          <input
            v-model="_email"
            type="email"
            required
            autocomplete="email"
            class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg outline-none focus:border-accent"
          />
        </label>
        <label v-if="_mode !== 'forgot'" class="flex flex-col gap-1 text-body text-muted">
          {{ t("auth.login.password") }}
          <input
            v-model="_password"
            type="password"
            required
            minlength="10"
            :autocomplete="_mode === 'sign-in' ? 'current-password' : 'new-password'"
            class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg outline-none focus:border-accent"
          />
        </label>
        <p v-if="auth.error" class="text-body text-danger" role="alert">{{ auth.error }}</p>
        <AppButton
          :icon="_mode === 'sign-in' ? PhSignIn : _mode === 'register' ? PhUserPlus : PhKey"
          :label="
            _mode === 'sign-in'
              ? t('auth.login.signIn')
              : _mode === 'register'
                ? t('auth.login.register')
                : t('auth.login.sendResetLink')
          "
          variant="primary"
          type="submit"
          :disabled="auth.busy"
          testid="auth-submit"
        />
        <AppButton
          v-if="_mode === 'sign-in'"
          :icon="PhKey"
          :label="t('auth.login.forgotPassword')"
          variant="ghost"
          testid="auth-forgot"
          @click="openForgot"
        />
        <AppButton
          v-if="_mode !== 'forgot'"
          :icon="_mode === 'sign-in' ? PhUserPlus : PhSignIn"
          :label="
            _mode === 'sign-in'
              ? t('auth.login.noAccountRegister')
              : t('auth.login.alreadyRegisteredSignIn')
          "
          variant="ghost"
          testid="auth-toggle"
          @click="toggleMode"
        />
        <AppButton
          v-if="_mode === 'forgot'"
          :icon="PhSignIn"
          :label="t('auth.login.backToSignIn')"
          variant="ghost"
          testid="auth-forgot-back"
          @click="backToSignIn"
        />
      </template>
    </form>
    <AppButton
      v-if="auth.authScreenRequested"
      :icon="PhArrowLeft"
      :label="t('auth.login.continueWithoutAccount')"
      variant="ghost"
      testid="auth-continue-guest"
      @click="auth.dismissAuthScreen()"
    />
    <AppButton
      :icon="PhChatText"
      :label="t('feedback.dialog.title')"
      variant="ghost"
      testid="login-feedback"
      @click="_feedbackOpen = true"
    />
    <FeedbackDialog v-if="_feedbackOpen" @close="_feedbackOpen = false" />
  </main>
</template>
