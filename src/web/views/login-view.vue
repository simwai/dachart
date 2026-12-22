<script setup lang="ts">
// Login / registration. One form, two modes; entered values survive a failed
// attempt (never lose user input) and the server's problem detail is shown.

import { ref } from "vue";

import { useAuthStore } from "../stores/auth-store";

const auth = useAuthStore();
const _email = ref("");
const _password = ref("");
const _mode = ref<"login" | "register">("login");

async function onSubmit(): Promise<void> {
  if (_mode.value === "login") {
    await auth.login(_email.value, _password.value);
  } else {
    await auth.register(_email.value, _password.value);
  }
}

function toggleMode(): void {
  _mode.value = _mode.value === "login" ? "register" : "login";
}
</script>

<template>
  <main class="login">
    <section class="card">
      <h1>DaChart</h1>
      <p class="subtitle">{{ _mode === "login" ? "Sign in" : "Create your account" }}</p>
      <form @submit.prevent="onSubmit">
        <label>
          Email
          <input
            v-model="_email"
            data-testid="auth-email"
            type="email"
            autocomplete="email"
            required
          />
        </label>
        <label>
          Password
          <input
            v-model="_password"
            data-testid="auth-password"
            type="password"
            autocomplete="current-password"
            required
          />
        </label>
        <p v-if="auth.error" class="error" data-testid="auth-error">{{ auth.error }}</p>
        <button type="submit" data-testid="auth-submit" :disabled="auth.busy">
          {{ _mode === "login" ? "Sign in" : "Register" }}
        </button>
      </form>
      <button class="link" data-testid="auth-toggle" @click="toggleMode">
        {{ _mode === "login" ? "No account yet? Register" : "Already registered? Sign in" }}
      </button>
    </section>
  </main>
</template>

<style scoped>
.login {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: calc(var(--spacing-unit) * 3);
}

.card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  padding: calc(var(--spacing-unit) * 4);
  width: 100%;
  max-width: 360px;
  display: flex;
  flex-direction: column;
  gap: calc(var(--spacing-unit) * 2);
}

h1 {
  margin: 0;
  font-size: 28px;
  letter-spacing: 0.02em;
}

.subtitle {
  margin: 0;
  color: var(--color-muted);
}

form {
  display: flex;
  flex-direction: column;
  gap: calc(var(--spacing-unit) * 2);
}

label {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-unit);
  color: var(--color-muted);
  font-size: 14px;
}

input {
  background: var(--color-surface-muted);
  border: 1px solid var(--color-border);
  border-radius: 6px;
  color: var(--color-text);
  padding: calc(var(--spacing-unit) * 1.25);
}

button[type="submit"] {
  background: var(--color-long);
  border: none;
  border-radius: 6px;
  color: #06222a;
  font-weight: 600;
  padding: calc(var(--spacing-unit) * 1.25);
}

button[type="submit"]:disabled {
  opacity: 0.6;
  cursor: wait;
}

.error {
  color: var(--color-danger);
  margin: 0;
}

.link {
  background: none;
  border: none;
  color: var(--color-long);
  padding: 0;
  text-align: left;
}
</style>
