import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The durable half of the save prompt's deferral: a job whose
// panel unmounted mid-run holds no session claim anymore, but
// its record still sits in the durable store as 'running' —
// detached, waiting for the resume on the next mount. From the
// guest's side that optimisation is still in progress, so a
// save noted then is held too, and raised only when the resumed
// run's settle empties the session registry. The store read is
// mocked: this environment has no IndexedDB.
// The durable read is stateful in these tests: a job is
// 'running' until its settle deletes it, and a settle deletes
// before it releases the session claim — the order the panel's
// executeJob keeps.
const durable = vi.hoisted(() => ({ running: true }))
vi.mock('../apps/web/src/pine/wfo-store.js', () => ({
  hasRunningWfoJob: vi.fn(async () => durable.running),
}))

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

beforeEach(() => {
  durable.running = true
  storage.removeItem('dachart.savePrompt.v1')
  vi.stubGlobal('window', { localStorage: storage })
  vi.stubGlobal('localStorage', storage)
  setActivePinia(createPinia())
})

afterEach(() => {
  expect(activeWfoJobCount.value).toBe(0)
  vi.unstubAllGlobals()
})

describe('save prompt deferral for a detached (durable) running job', () => {
  it('holds a save noted while a detached job is still running', async () => {
    const store = useSavePromptStore()
    store.noteGuestSave()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(store.visible).toBe(false)
  })

  it('stays held when a claim is released but the durable job is still running', async () => {
    const store = useSavePromptStore()
    store.noteGuestSave()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(store.visible).toBe(false)
    // A panel unmounting mid-run releases its claim the same
    // way a settle does — the registry cannot tell them apart,
    // but the durable store can: the job is still 'running'
    // there, so the prompt stays held.
    const claim = acquireWfoJob({
      instanceKey: 'pane:study-1',
      jobId: 'pane:study-1#detached',
      label: 'detached job',
      startedAtMs: 2_000,
    })
    expect(claim.ok).toBe(true)
    releaseWfoJob('pane:study-1#detached')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(store.visible).toBe(false)
  })

  it('raises the held prompt when the resumed run settles', async () => {
    const store = useSavePromptStore()
    store.noteGuestSave()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(store.visible).toBe(false)
    // The next mount resumes the job: a claim is taken; the
    // settle deletes the durable job and only then releases
    // the claim — that release is the held prompt's moment.
    const claim = acquireWfoJob({
      instanceKey: 'pane:study-1',
      jobId: 'pane:study-1#resumed',
      label: 'resumed job',
      startedAtMs: 2_000,
    })
    expect(claim.ok).toBe(true)
    durable.running = false
    releaseWfoJob('pane:study-1#resumed')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(store.visible).toBe(true)
  })

  it('a dismissed guest is not raised even when the detached run settles', async () => {
    storage.setItem('dachart.savePrompt.v1', 'dismissed')
    const store = useSavePromptStore()
    store.noteGuestSave()
    await new Promise((resolve) => setTimeout(resolve, 0))
    const claim = acquireWfoJob({
      instanceKey: 'pane:study-1',
      jobId: 'pane:study-1#resumed',
      label: 'resumed job',
      startedAtMs: 2_000,
    })
    expect(claim.ok).toBe(true)
    durable.running = false
    releaseWfoJob('pane:study-1#resumed')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(store.visible).toBe(false)
  })
})
