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
// wiring that makes it so: the unmount path detaches every
// session and deletes nothing, and the execution's detach guard
// (a per-execution mark, so a remount's new execution cannot
// re-arm the detached one's settle) stands before every settle
// write that could convert or delete the job. The execution
// lives in the sessions module since the
// per-instance session refactor (2027-01-01), so the contract is
// pinned across both files: the panel's unmount hook and the
// module's detach + execute functions.
const panelSource = readFileSync(
  fileURLToPath(new URL('../apps/web/src/components/wfo-panel.vue', import.meta.url)),
  'utf8',
)
const sessionsSource = readFileSync(
  fileURLToPath(new URL('../apps/web/src/pine/wfo-job-sessions.ts', import.meta.url)),
  'utf8',
)

function section(source: string, from: string, to: string): string {
  const start = source.indexOf(from)
  expect(start, `section start not found: ${from}`).toBeGreaterThanOrEqual(0)
  const end = source.indexOf(to, start)
  expect(end, `section end not found: ${to}`).toBeGreaterThan(start)
  return source.slice(start, end)
}

describe('wfo panel unmount durability', () => {
  it('the unmount path detaches the sessions and never touches the job store', () => {
    const unmount = section(panelSource, 'onUnmounted(() => {', '})')
    expect(unmount).toContain('detachAllWfoJobSessions()')
    // Resource cleanup and the session-claim release are all an
    // unmount may do; converting or deleting the durable job here
    // is the defect this file exists to keep out.
    expect(unmount).not.toContain('deleteWfoJob')
    expect(unmount).not.toContain('saveWfoJob')
    expect(unmount).not.toContain('saveWfoResult')
  })

  it('the detach itself arms the flag, stops the pool scopes and writes nothing', () => {
    const detach = section(
      sessionsSource,
      'export function detachAllWfoJobSessions(',
      '/** The session claim for a job',
    )
    expect(detach).toContain('session.detachMark += 1')
    expect(detach).toContain('session.poolScope?.cancel()')
    expect(detach).not.toContain('deleteWfoJob')
    expect(detach).not.toContain('saveWfoJob')
    expect(detach).not.toContain('saveWfoResult')
  })

  it('the detach guard stands before every settle write in the execution', () => {
    const execute = section(sessionsSource, 'export async function executeWfoJob(', '\n}\n')
    const guard = execute.indexOf('if (session.detachMark !== detachMark)')
    expect(guard, 'detach guard not found in executeWfoJob').toBeGreaterThanOrEqual(0)
    // The pause-branch conversion, the fresh-run failure deletion
    // and the success conversion all sit behind the guard: a
    // detached execution returns before any of them can run.
    for (const settleWrite of ['await saveWfoResult(record)', 'await deleteWfoJob(job.jobId)']) {
      const at = execute.indexOf(settleWrite)
      expect(at, `${settleWrite} not found in executeWfoJob`).toBeGreaterThan(guard)
    }
    const pauseConversion = execute.indexOf("status: 'paused'")
    expect(pauseConversion).toBeGreaterThan(guard)
  })

  it('the only job deletions are the two settle paths behind the guard', () => {
    const panelDeletions = panelSource.match(/deleteWfoJob\(/g) ?? []
    const sessionDeletions = sessionsSource.match(/deleteWfoJob\(/g) ?? []
    // Success conversion and the fresh-failure path — nowhere
    // else may a job record be deleted.
    expect(panelDeletions.length).toBe(0)
    expect(sessionDeletions.length).toBe(2)
  })

  it('startRun holds the session claim before its first layout write', () => {
    const start = section(
      panelSource,
      'async function startRun(): Promise<void> {',
      'function cancelSessionRun(',
    )
    const claim = start.indexOf('buildWfoJobClaim(job, jobClaimLabel(job))')
    const write = start.indexOf("emit('configChange', config)")
    expect(claim, 'startRun does not take the claim').toBeGreaterThanOrEqual(0)
    expect(write, 'startRun does not write its config').toBeGreaterThan(claim)
    // …and the execution runs on that claim instead of a second one.
    expect(start).toContain('claim: preClaim.ok ? preClaim.value : undefined')
  })

  it('an explicit cancel persists its own mark, independent of the settle', () => {
    const cancel = section(
      panelSource,
      'function cancelSessionRun(session: WfoJobSession): void {',
      'function pauseSessionRun(',
    )
    // The cancelled status is written by the cancel path itself,
    // so a panel that unmounts right after a cancel leaves a job
    // the next mount finalises instead of resuming.
    expect(cancel).toContain("status: 'cancelled'")
    expect(cancel).toContain('saveWfoJob')
  })
})
