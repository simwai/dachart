import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  GUEST_SIGNUP_MODAL_BACKTEST_THRESHOLD,
  useGuestSignupModalStore,
} from '../apps/web/src/stores/guest-signup-modal-store.js'

class FakeStorage {
  private _map = new Map<string, string>()

  getItem(key: string): string | null {
    return this._map.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this._map.set(key, value)
  }

  removeItem(key: string): void {
    this._map.delete(key)
  }
}

const storage = new FakeStorage()

beforeEach(() => {
  storage.removeItem('dachart.guestSignupModal.v1')
  vi.stubGlobal('window', {
    localStorage: storage,
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
  })
  vi.stubGlobal('localStorage', storage)
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function noteGuestRuns(store: ReturnType<typeof useGuestSignupModalStore>, count: number): void {
  for (let index = 0; index < count; index += 1) {
    store.noteBacktestCompleted(false)
  }
}

describe('guest signup modal store', () => {
  it('stays hidden until the fifth guest backtest, then shows', () => {
    const store = useGuestSignupModalStore()
    noteGuestRuns(store, GUEST_SIGNUP_MODAL_BACKTEST_THRESHOLD - 1)
    expect(store.visible).toBe(false)
    store.noteBacktestCompleted(false)
    expect(store.visible).toBe(true)
  })

  it('counts across visits: the tally survives a fresh store', () => {
    const first = useGuestSignupModalStore()
    noteGuestRuns(first, 3)
    expect(first.visible).toBe(false)

    setActivePinia(createPinia())
    const second = useGuestSignupModalStore()
    noteGuestRuns(second, GUEST_SIGNUP_MODAL_BACKTEST_THRESHOLD - 3)
    expect(second.visible).toBe(true)
  })

  it('never counts or shows for a signed-in visitor', () => {
    const store = useGuestSignupModalStore()
    for (let index = 0; index < GUEST_SIGNUP_MODAL_BACKTEST_THRESHOLD + 2; index += 1) {
      store.noteBacktestCompleted(true)
    }
    expect(store.visible).toBe(false)
    // The signed-in runs left no tally behind for a later guest phase.
    noteGuestRuns(store, GUEST_SIGNUP_MODAL_BACKTEST_THRESHOLD - 1)
    expect(store.visible).toBe(false)
    store.noteBacktestCompleted(false)
    expect(store.visible).toBe(true)
  })

  it('a dismissal is forever: later backtests and visits never re-show it', () => {
    const first = useGuestSignupModalStore()
    noteGuestRuns(first, GUEST_SIGNUP_MODAL_BACKTEST_THRESHOLD)
    expect(first.visible).toBe(true)
    first.dismiss()
    expect(first.visible).toBe(false)
    noteGuestRuns(first, 3)
    expect(first.visible).toBe(false)

    setActivePinia(createPinia())
    const second = useGuestSignupModalStore()
    noteGuestRuns(second, GUEST_SIGNUP_MODAL_BACKTEST_THRESHOLD)
    expect(second.visible).toBe(false)
  })

  it('the seen flag is persisted at show time, before any dismissal', () => {
    const first = useGuestSignupModalStore()
    noteGuestRuns(first, GUEST_SIGNUP_MODAL_BACKTEST_THRESHOLD)
    expect(first.visible).toBe(true)
    // No dismiss, no signup: the browser "crashes" here. A fresh
    // store in the same browser must still never show the modal.
    setActivePinia(createPinia())
    const second = useGuestSignupModalStore()
    noteGuestRuns(second, GUEST_SIGNUP_MODAL_BACKTEST_THRESHOLD)
    expect(second.visible).toBe(false)
  })

  it('the signup path hides the modal and it never returns', () => {
    const first = useGuestSignupModalStore()
    noteGuestRuns(first, GUEST_SIGNUP_MODAL_BACKTEST_THRESHOLD)
    expect(first.visible).toBe(true)
    first.signup()
    expect(first.visible).toBe(false)

    setActivePinia(createPinia())
    const second = useGuestSignupModalStore()
    noteGuestRuns(second, GUEST_SIGNUP_MODAL_BACKTEST_THRESHOLD)
    expect(second.visible).toBe(false)
  })
})
