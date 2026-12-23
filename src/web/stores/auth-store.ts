// Auth state (Pinia, Composition API setup store).
// The access token lives in memory only -- never in localStorage
// (design rule: uncommitted state may persist, secrets may not).

import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { AuthResponse, UserView } from "../../shared/api-types.js";
import { postJson } from "../api/http-client";

export const useAuthStore = defineStore("auth", () => {
  const _accessToken = ref<string | undefined>(undefined);
  const _user = ref<UserView | undefined>(undefined);
  const _error = ref<string | undefined>(undefined);
  const _busy = ref(false);

  const isAuthenticated = computed(() => _accessToken.value !== undefined);
  const accessToken = computed(() => _accessToken.value);
  const user = computed(() => _user.value);
  const error = computed(() => _error.value);
  const busy = computed(() => _busy.value);

  async function _submit(path: string, email: string, password: string): Promise<boolean> {
    _busy.value = true;
    _error.value = undefined;
    const result = await postJson<AuthResponse>(path, { email, password });
    _busy.value = false;
    if (!result.ok) {
      // The form keeps the entered values; only the error is surfaced.
      _error.value = result.error.message;
      return false;
    }
    _accessToken.value = result.value.accessToken;
    _user.value = result.value.user;
    return true;
  }

  function login(email: string, password: string): Promise<boolean> {
    return _submit("/api/v1/auth/login", email, password);
  }

  function register(email: string, password: string): Promise<boolean> {
    return _submit("/api/v1/auth/register", email, password);
  }

  function logout(): void {
    _accessToken.value = undefined;
    _user.value = undefined;
    _error.value = undefined;
  }

  return { isAuthenticated, accessToken, user, error, busy, login, register, logout };
});
