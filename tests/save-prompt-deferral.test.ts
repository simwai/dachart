import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  acquireWfoJob,
  activeWfoJobCount,
  releaseWfoJob,
} from '../apps/web/src/pine/wfo-active-jobs.js'
import { useSavePromptStore } from '../apps/web/src/stores/save-prompt-store.js'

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
const acquired: string[] = []

function startJob(instanceKey: string): void {
  const jobId = `${instanceKey}#${acquired.length}`
  const claim = acquireWfoJob({
    instanceKey,
    jobId,
    label: `job on ${instanceKey}`,
    startedAtMs: 1_000,
  })
  expect(claim.ok).toBe(true)
  acquired.push(jobId)
}

function settleJob(jobId: string): void {
  releaseWfoJob(jobId)
  acquired.splice(acquired.indexOf(jobId), 1)
}

beforeEach(() => {
  storage.removeItem('dachart.savePrompt.v1')
  vi.stubGlobal('window', { localStorage: storage })
  vi.stubGlobal('localStorage', storage)
  setActivePinia(createPinia())
})

afterEach(() => {
  while (acquired.length > 0) {
    releaseWfoJob(acquired.pop() as string)
  }
  expect(activeWfoJobCount.value).toBe(0)
  vi.unstubAllGlobals()
})

// The guest save prompt belongs to the moment of saving — except
// while an optimisation job is running. The saves landing then are
// the job's own live-apply writes, and the prompt's appearance
// remounts the tester subtree under the panel: a sign-up nudge
// must never interrupt a working run. These tests pin the
// deferral: noted during a run, raised at the settle, never
// raised for a guest who already dismissed it.
describe('save prompt deferral while an optimisation job runs', () => {
  it('shows when no job is active anywhere', async () => {
    const store = useSavePromptStore()
    store.noteGuestSave()
    // The durable-store check resolves first (this environment
    // has no IndexedDB, so the store reads as empty — the same
    // answer a guest with no jobs gets).
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(store.visible).toBe(true)
  })

  it('holds a save noted mid-run and raises it when the job settles', async () => {
    const store = useSavePromptStore()
    startJob('pane:study-1')
    store.noteGuestSave()
    expect(store.visible).toBe(false)
    settleJob(acquired[0] as string)
    // The raise re-checks the durable store first (a released
    // claim can also mean a detached job); with no IndexedDB in
    // this environment the store reads as empty, as it does for
    // a guest whose job truly settled.
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(store.visible).toBe(true)
  })

  it('waits for the last of several running jobs', async () => {
    const store = useSavePromptStore()
    startJob('pane:study-1')
    startJob('pane:study-2')
    store.noteGuestSave()
    settleJob(acquired[0] as string)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(store.visible).toBe(false)
    settleJob(acquired[0] as string)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(store.visible).toBe(true)
  })

  it('never raises a held prompt for a guest who dismissed it in the meantime', () => {
    const store = useSavePromptStore()
    startJob('pane:study-1')
    store.noteGuestSave()
    // The dismissal lands through the store's own bookkeeping:
    // the marker is what wasDismissed() reads on release.
    storage.setItem('dachart.savePrompt.v1', 'dismissed')
    settleJob(acquired[0] as string)
    expect(store.visible).toBe(false)
  })

  it('drops the held prompt when the guest takes the sign-up path mid-run', () => {
    const store = useSavePromptStore()
    startJob('pane:study-1')
    store.noteGuestSave()
    store.close()
    settleJob(acquired[0] as string)
    expect(store.visible).toBe(false)
  })

  it('a dismissed guest is never held or raised, job or not', () => {
    storage.setItem('dachart.savePrompt.v1', 'dismissed')
    const store = useSavePromptStore()
    startJob('pane:study-1')
    store.noteGuestSave()
    settleJob(acquired[0] as string)
    expect(store.visible).toBe(false)
  })
})
