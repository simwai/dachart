import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

// The unmount contract, pinned at the source because the panel is
// a Vue SFC and this suite has no DOM harness: a durable WFO job
// belongs to the store, not to the component, so unmounting the
// panel mid-run (the guest save prompt's appearance remounts the
// tester subtree — production, 2026-12-31: the pool died, the
// fresh job was deleted, the Runs list stood empty) must leave
// the job to the checkpoint/resume path. The only termination
// path is an explicit user Cancel. These assertions pin the
// wiring that makes it so: the unmount path arms the detach flag
// and deletes nothing, and executeJob's detach guard stands
// before every settle write that could convert or delete the job.
const panelSource = readFileSync(
  fileURLToPath(new URL('../apps/web/src/components/wfo-panel.vue', import.meta.url)),
  'utf8',
)

function section(from: string, to: string): string {
  const start = panelSource.indexOf(from)
  expect(start, `section start not found: ${from}`).toBeGreaterThanOrEqual(0)
  const end = panelSource.indexOf(to, start)
  expect(end, `section end not found: ${to}`).toBeGreaterThan(start)
  return panelSource.slice(start, end)
}

describe('wfo panel unmount durability', () => {
  it('the unmount path arms the detach flag and never touches the job store', () => {
    const unmount = section('onUnmounted(() => {', '})')
    expect(unmount).toContain('_unmounted = true')
    // Resource cleanup and the session-claim release are all an
    // unmount may do; converting or deleting the durable job here
    // is the defect this file exists to keep out.
    expect(unmount).not.toContain('deleteWfoJob')
    expect(unmount).not.toContain('saveWfoJob')
    expect(unmount).not.toContain('saveWfoResult')
  })

  it('the detach guard stands before every settle write in executeJob', () => {
    const execute = section('async function executeJob(', '/**\n * Hand a configuration')
    const guard = execute.indexOf('if (_unmounted)')
    expect(guard, 'detach guard not found in executeJob').toBeGreaterThanOrEqual(0)
    // The pause-branch conversion, the fresh-run failure deletion
    // and the success conversion all sit behind the guard: an
    // unmounted execution returns before any of them can run.
    for (const settleWrite of ['await saveWfoResult(record)', 'await deleteWfoJob(job.jobId)']) {
      const at = execute.indexOf(settleWrite)
      expect(at, `${settleWrite} not found in executeJob`).toBeGreaterThan(guard)
    }
    const pauseConversion = execute.indexOf("status: 'paused'")
    expect(pauseConversion).toBeGreaterThan(guard)
  })

  it('the only job deletions in the panel are the two settle paths behind the guard', () => {
    const deletions = panelSource.match(/deleteWfoJob\(/g) ?? []
    // Success conversion and the fresh-failure path — nowhere
    // else in the panel may a job record be deleted.
    expect(deletions.length).toBe(2)
  })

  it('startRun holds the session claim before its first layout write', () => {
    const start = section('async function startRun(): Promise<void> {', 'function cancelRun()')
    const claim = start.indexOf('claimForJob(job)')
    const write = start.indexOf("emit('configChange', config)")
    expect(claim, 'startRun does not take the claim').toBeGreaterThanOrEqual(0)
    expect(write, 'startRun does not write its config').toBeGreaterThan(claim)
    // …and executeJob runs on that claim instead of a second one.
    expect(start).toContain('claim: preClaim.ok ? preClaim.value : undefined')
  })

  it('an explicit cancel persists its own mark, independent of the settle', () => {
    const cancel = section('function cancelRun(): void {', 'function pauseRun()')
    // The cancelled status is written by cancelRun itself, so a
    // panel that unmounts right after a cancel leaves a job the
    // next mount finalises instead of resuming.
    expect(cancel).toContain("status: 'cancelled'")
    expect(cancel).toContain('saveWfoJob')
  })
})
