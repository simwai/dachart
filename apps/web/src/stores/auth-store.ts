// The access token lives in memory only -- never in localStorage:
// uncommitted state may persist, secrets may not. The long-lived half of
// the session is the httpOnly refresh cookie, which this code can cause
// the browser to send but can never read.
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import {
  authResponseSchema,
  passwordResetAcceptedSchema,
  passwordResetConfirmedSchema,
} from '@dachart/shared/api-types.js'
import { type AuthResponse } from '@dachart/shared/auth-response.interface.js'
import { type UserView } from '@dachart/shared/user-view.interface.js'
import { ANALYTICS_EVENT, setAnalyticsExcluded, trackAnalyticsEvent } from '../analytics'
import { accountClient } from '../api/account-client'
import { postJson, postNoContent, setUnauthorizedHandler } from '../api/http-client'

export const useAuthStore = defineStore('auth', () => {
  const _accessToken = ref<string | undefined>(undefined)
  const _user = ref<UserView | undefined>(undefined)
  const _error = ref<string | undefined>(undefined)
  const _busy = ref(false)
  // A guest works in the chart first; the auth screen only mounts
  // when the guest (or a signed-out visitor following a link) asks
  // for it, and it can always be dismissed back into the chart.
  const _authScreenRequested = ref(false)
  const _authScreenMode = ref<'sign-in' | 'register'>('register')

  const isAuthenticated = computed(() => _accessToken.value !== undefined)
  const accessToken = computed(() => _accessToken.value)
  const user = computed(() => _user.value)
  const error = computed(() => _error.value)
  const busy = computed(() => _busy.value)
  const authScreenRequested = computed(() => _authScreenRequested.value)
  const authScreenMode = computed(() => _authScreenMode.value)

  function requestAuthScreen(mode: 'sign-in' | 'register'): void {
    // Every path into the auth screen funnels through here, so this is
    // the one place a register click can be counted: the count says
    // how many guests reached for an account, before any form outcome.
    if (mode === 'register' && !isAuthenticated.value) {
      trackAnalyticsEvent(ANALYTICS_EVENT.registerClicked)
    }
    _authScreenMode.value = mode
    _authScreenRequested.value = true
    _error.value = undefined
  }

  function dismissAuthScreen(): void {
    _authScreenRequested.value = false
  }

  function _applySession(session: AuthResponse): void {
    _accessToken.value = session.accessToken
    _user.value = session.user
    _authScreenRequested.value = false
    // The operator's own usage stays out of the analytics: his admin
    // flag is what marks the session as his, and the exclusion
    // persists on the device so his guest-mode testing after a
    // sign-out stays uncounted too (see analytics.ts).
    setAnalyticsExcluded(session.user.isAdmin)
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
    return _submit('/auth/login', email, password)
  }

  /**
   * Always reports success on a well-formed request: the server
   * answers identically whether or not the email has an account, and
   * the UI repeats that same neutral message.
   */
  async function requestPasswordReset(email: string): Promise<boolean> {
    _busy.value = true
    _error.value = undefined
    const result = await postJson(
      '/auth/password-reset/request',
      { email },
      passwordResetAcceptedSchema,
    )
    _busy.value = false
    if (!result.ok) {
      _error.value = result.error.message
      return false
    }
    return true
  }

  async function confirmPasswordReset(token: string, password: string): Promise<boolean> {
    _busy.value = true
    _error.value = undefined
    const result = await postJson(
      '/auth/password-reset/confirm',
      { token, password },
      passwordResetConfirmedSchema,
    )
    _busy.value = false
    if (!result.ok) {
      _error.value = result.error.message
      return false
    }
    return true
  }

  function register(email: string, password: string): Promise<boolean> {
    return _submit('/auth/register', email, password)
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
      const result = await postJson('/auth/refresh', {}, authResponseSchema)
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

  /** Re-read the account view from the server (the session's user
   * snapshot can predate a settings change made elsewhere). */
  async function refreshMe(): Promise<void> {
    if (_accessToken.value === undefined) {
      return
    }
    const result = await accountClient.me(_accessToken.value)
    if (result.ok) {
      _user.value = result.value
    }
  }

  /** Set the Community Best opt-out. Turning it on also withdraws
   * any title the account currently holds (the server does that in
   * the same request). Resolves whether the change landed; the
   * local user view is replaced with the server's answer. */
  async function setCommunityBestOptOut(optOut: boolean): Promise<boolean> {
    if (_accessToken.value === undefined) {
      return false
    }
    const result = await accountClient.updateSettings(_accessToken.value, {
      communityBestOptOut: optOut,
    })
    if (!result.ok) {
      return false
    }
    _user.value = result.value
    return true
  }

  async function logout(): Promise<void> {
    // The server call revokes the session and clears the cookie; local
    // state is dropped either way, since a half-logged-in client whose
    // logout request failed would otherwise keep a dead token.
    await postNoContent('/auth/logout')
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
    authScreenRequested,
    authScreenMode,
    requestAuthScreen,
    dismissAuthScreen,
    login,
    register,
    requestPasswordReset,
    confirmPasswordReset,
    refreshMe,
    setCommunityBestOptOut,
    logout,
    restoreSession,
  }
})
