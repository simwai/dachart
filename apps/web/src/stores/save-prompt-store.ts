import { defineStore } from 'pinia'
import { from } from 'super-result'
import { computed, ref } from 'vue'

import { activeWfoJobCount, onWfoJobsSettled } from '../pine/wfo-active-jobs'

// The dismissal is a browser fact, kept next to the first-run
// marker: a guest who waved the prompt away is not asked again on
// every save and every visit. Signing up stays one tap away in the
// toolbar the whole time; this prompt is the moment-of-save nudge,
// not the only door.
const SAVE_PROMPT_STORAGE_KEY = 'dachart.savePrompt.v1'

function wasDismissed(): boolean {
  const stored = from(() => localStorage.getItem(SAVE_PROMPT_STORAGE_KEY))
  return stored.ok && stored.value === 'dismissed'
}

/**
 * The sign-up prompt that belongs to the moment of saving. Guests
 * explore freely and their saves land in this browser's guest
 * workspace; the first time a guest actually saves something — a
 * script from the editor, or a layout the autosave just persisted —
 * this store raises the prompt once: the work is in this browser
 * only, an account is what keeps it. The prompt never blocks: it
 * floats over the app, dismisses for good, and the save it followed
 * has already completed locally either way.
 *
 * One moment is not a saving moment for the prompt: while an
 * optimisation job is running, the saves landing are the job's own
 * live-apply writes, and the prompt's appearance remounts the
 * tester subtree under the panel — an interruption a working run
 * must never pay for a sign-up nudge. A save noted during a run is
 * held pending instead and raised when the last job settles; the
 * save itself has landed either way, so nothing is lost by
 * waiting, and a guest who dismissed the prompt earlier is never
 * held or raised at all.
 */
export const useSavePromptStore = defineStore('save-prompt', () => {
  const _visible = ref(false)
  const _pending = ref(false)

  const visible = computed(() => _visible.value)

  function noteGuestSave(): void {
    if (_visible.value || wasDismissed()) {
      return
    }
    if (activeWfoJobCount.value > 0) {
      _pending.value = true
      return
    }
    _visible.value = true
  }

  // The held prompt's release: the moment the last optimisation
  // job settles, a save noted during the run gets its moment
  // after all — unless the guest dismissed the prompt in the
  // meantime, which stays final. The subscription lives as long
  // as the store (an app-lifetime singleton), so it is never
  // unsubscribed.
  onWfoJobsSettled(() => {
    if (_pending.value) {
      _pending.value = false
      if (!wasDismissed()) {
        _visible.value = true
      }
    }
  })

  function dismiss(): void {
    _visible.value = false
    _pending.value = false
    void from(() => {
      localStorage.setItem(SAVE_PROMPT_STORAGE_KEY, 'dismissed')
    })
  }

  /** Hide without remembering: the guest took the sign-up path (or
   * signed in some other way), so there is nothing to dismiss. */
  function close(): void {
    _visible.value = false
    _pending.value = false
  }

  return { visible, noteGuestSave, dismiss, close }
})
