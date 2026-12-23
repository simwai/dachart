<script setup lang="ts">
// Sign-in / registration. One form, two modes; entered values survive a
// failed attempt (never lose user input) and the server's problem detail is
// shown verbatim.

import { PhSignIn, PhUserPlus } from "@phosphor-icons/vue";
import { ref } from "vue";

import AppButton from "../components/app-button.vue";
import { useAuthStore } from "../stores/auth-store";

const auth = useAuthStore();

const _email = ref("");
const _password = ref("");
const _mode = ref<"sign-in" | "register">("sign-in");

async function submit(): Promise<void> {
  if (_mode.value === "sign-in") {
    await auth.login(_email.value, _password.value);
  } else {
    await auth.register(_email.value, _password.value);
  }
}

function toggleMode(): void {
  _mode.value = _mode.value === "sign-in" ? "register" : "sign-in";
}
</script>

<template>
  <main class="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center gap-3 p-4">
    <h1 class="text-xl font-semibold tracking-tight">DaChart</h1>
    <p class="text-sm text-muted">
      {{ _mode === "sign-in" ? "Sign in to your workspace." : "Create your account." }}
    </p>
    <form
      class="flex flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-4"
      @submit.prevent="submit"
    >
      <label class="flex flex-col gap-1 text-[13px] text-muted">
        Email
        <input
          v-model="_email"
          type="email"
          required
          autocomplete="email"
          class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-sm text-fg outline-none focus:border-accent"
        />
      </label>
      <label class="flex flex-col gap-1 text-[13px] text-muted">
        Password
        <input
          v-model="_password"
          type="password"
          required
          minlength="8"
          :autocomplete="_mode === 'sign-in' ? 'current-password' : 'new-password'"
          class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-sm text-fg outline-none focus:border-accent"
        />
      </label>
      <p v-if="auth.error" class="text-sm text-danger" role="alert">{{ auth.error }}</p>
      <AppButton
        :icon="_mode === 'sign-in' ? PhSignIn : PhUserPlus"
        :label="_mode === 'sign-in' ? 'Sign in' : 'Register'"
        variant="primary"
        type="submit"
        :disabled="auth.busy"
        testid="auth-submit"
      />
      <AppButton
        :icon="_mode === 'sign-in' ? PhUserPlus : PhSignIn"
        :label="_mode === 'sign-in' ? 'No account yet? Register' : 'Already registered? Sign in'"
        variant="ghost"
        testid="auth-toggle"
        @click="toggleMode"
      />
    </form>
  </main>
</template>
