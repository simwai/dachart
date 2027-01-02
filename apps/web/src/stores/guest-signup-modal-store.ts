import { defineStore } from 'pinia'
import { from } from 'super-result'
import { computed, ref } from 'vue'

import { ANALYTICS_EVENT, trackAnalyticsEvent } from '../analytics'

// The counter and the seen flag are browser facts, kept next to the
// first-run and save-prompt markers: they measure what this browser
// did as a guest, not who the visitor is, so they belong in
// localStorage and never in an account.
const GUEST_SIGNUP_MODAL_STORAGE_KEY = 'dachart.guestSignupModal.v1'

// A guest who has finished five backtests has felt the tester work;
// that is the one moment a sign-up ask has earned its interruption.
// Fewer would nag people still exploring, more would miss the point
// where the guest's work starts to matter to them.
export const GUEST_SIGNUP_MODAL_BACKTEST_THRESHOLD = 5

interface GuestSignupModalState {
  readonly backtests: number
  readonly seen: boolean
}

function readState(): GuestSignupModalState {
  const stored = from(() => localStorage.getItem(GUEST_SIGNUP_MODAL_STORAGE_KEY))
  const raw = stored.ok ? stored.value : null
  if (raw === null) {
    return { backtests: 0, seen: false }
  }
  const parsed = from(() => JSON.parse(raw) as Partial<GuestSignupModalState>)
  if (!parsed.ok) {
    return { backtests: 0, seen: false }
  }
  return {
    backtests: typeof parsed.value.backtests === 'number' ? parsed.value.backtests : 0,
    seen: parsed.value.seen === true,
  }
}

function writeState(state: GuestSignupModalState): void {
  // Storage full/blocked: the state stays in memory for this visit;
  // the worst case is the modal showing once more on a later visit,
  // never lost work.
  void from(() => {
    localStorage.setItem(GUEST_SIGNUP_MODAL_STORAGE_KEY, JSON.stringify(state))
  })
}

/**
 * The one-time sign-up modal for guests who backtest. Every finished
 * tester run a guest completes is counted in this browser; at the
 * fifth, the modal is shown exactly once: the seen flag is persisted
 * before the modal opens, so dismissing it (or anything else that
 * happens afterwards) can never bring it back in this browser.
 * Signed-in runs are not counted at all — the modal exists to offer
 * guests an account, and a signed-in visitor already has one.
 */
export const useGuestSignupModalStore = defineStore('guest-signup-modal', () => {
  const _visible = ref(false)
  const _state = ref<GuestSignupModalState>(readState())

  const visible = computed(() => _visible.value)

  function noteBacktestCompleted(isAuthenticated: boolean): void {
    if (isAuthenticated || _state.value.seen) {
      return
    }
    const backtests = _state.value.backtests + 1
    const reached = backtests >= GUEST_SIGNUP_MODAL_BACKTEST_THRESHOLD
    _state.value = { backtests, seen: reached }
    writeState(_state.value)
    if (reached) {
      _visible.value = true
      trackAnalyticsEvent(ANALYTICS_EVENT.guestModalShown)
    }
  }

  function dismiss(): void {
    if (!_visible.value) {
      return
    }
    _visible.value = false
    trackAnalyticsEvent(ANALYTICS_EVENT.guestModalDismissed)
  }

  /** The guest took the sign-up path: hide and count the click; the
   * register flow itself reports its own click from the auth store. */
  function signup(): void {
    if (!_visible.value) {
      return
    }
    _visible.value = false
    trackAnalyticsEvent(ANALYTICS_EVENT.guestModalSignupClicked)
  }

  /** Hide without an event: the visitor signed in some other way
   * while the modal was open, so there is nothing to dismiss. */
  function close(): void {
    _visible.value = false
  }

  return { visible, noteBacktestCompleted, dismiss, signup, close }
})
