import { from } from 'super-result'

// The first-run marker: one localStorage key recording that this
// browser has already been given the first screen (the example
// layout with its strategy applied). It is a browser fact, not
// account data — a new account in a browser that already saw the
// first screen does not need it again, and a returning guest whose
// saved layouts are gone falls back to the plain default instead of
// being re-seeded with the example forever.
const FIRST_RUN_STORAGE_KEY = 'dachart.firstRun.v1'

export function isFirstRun(): boolean {
  const stored = from(() => localStorage.getItem(FIRST_RUN_STORAGE_KEY))
  return !stored.ok || stored.value === null
}

export function markFirstRunSeen(): void {
  // Storage full/blocked: the marker stays unset and a later visit
  // may seed the example again — a repeat welcome, never lost work.
  void from(() => {
    localStorage.setItem(FIRST_RUN_STORAGE_KEY, 'seen')
  })
}
