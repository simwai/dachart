// The access token lives in memory only -- never in localStorage:
// uncommitted state may persist, secrets may not. The long-lived half of
// the session is the httpOnly refresh cookie, which this code can cause
// the browser to send but can never read.
import { defineStore } from "pinia"
import { computed, ref } from "vue"

import { authResponseSchema, type AuthResponse, type UserView } from "../../shared/api-types.js"
import { postJson, postNoContent, setUnauthorizedHandler } from "../api/http-client"

export const useAuthStore = defineStore("auth", () => {
  const _accessToken = ref<string | undefined>(undefined)
  const _user = ref<UserView | undefined>(undefined)
  const _error = ref<string | undefined>(undefined)
  const _busy = ref(false)

  const isAuthenticated = computed(() => _accessToken.value !== undefined)
  const accessToken = computed(() => _accessToken.value)
  const user = computed(() => _user.value)
  const error = computed(() => _error.value)
  const busy = computed(() => _busy.value)

  function _applySession(session: AuthResponse): void {
    _accessToken.value = session.accessToken
    _user.value = session.user
  }

  function _clearSession(): void {
    _accessToken.value = undefined
    _user.value = undefined
    _error.value = undefined
  }

  async function _submit(path: string, email: string, password: string): Promise<boolean> {
    _busy.value = true
    _error.value = undefined
    const result = await postJson(path, { email, password }, authResponseSchema)
    _busy.value = false
    if (!result.ok) {
      // The form keeps the entered values; only the error is surfaced.
      _error.value = result.error.message
      return false
    }
    _applySession(result.value)
    return true
  }

  function login(email: string, password: string): Promise<boolean> {
    return _submit("/api/v1/auth/login", email, password)
  }

  function register(email: string, password: string): Promise<boolean> {
    return _submit("/api/v1/auth/register", email, password)
  }

  let _refreshInFlight: Promise<boolean> | undefined

  // Single-flight: several calls can hit an expired token in the same
  // tick, and each refresh rotates the cookie -- parallel refreshes
  // would invalidate one another.
  function refreshSession(): Promise<boolean> {
    if (_refreshInFlight !== undefined) {
      return _refreshInFlight
    }
    const run = (async (): Promise<boolean> => {
      const result = await postJson("/api/v1/auth/refresh", {}, authResponseSchema)
      if (!result.ok) {
        _clearSession()
        return false
      }
      _applySession(result.value)
      return true
    })()
    _refreshInFlight = run
    void run.then(() => {
      if (_refreshInFlight === run) {
        _refreshInFlight = undefined
      }
    })
    return run
  }

  // Boot path: a returning user with a live refresh cookie lands in the
  // app without ever seeing the login form.
  async function restoreSession(): Promise<boolean> {
    return refreshSession()
  }

  async function logout(): Promise<void> {
    // The server call revokes the session and clears the cookie; local
    // state is dropped either way, since a half-logged-in client whose
    // logout request failed would otherwise keep a dead token.
    await postNoContent("/api/v1/auth/logout")
    _clearSession()
  }

  setUnauthorizedHandler(async () => {
    const renewed = await refreshSession()
    return renewed ? _accessToken.value : undefined
  })

  return {
    isAuthenticated,
    accessToken,
    user,
    error,
    busy,
    login,
    register,
    logout,
    restoreSession,
  }
})
