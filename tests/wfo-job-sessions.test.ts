import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'

import { type WfoConfig } from '../packages/shared/src/wfo.js'
import { type WfoJobRecord } from '../packages/shared/src/wfo-job-record.interface.js'
import { releaseWfoJob } from '../apps/web/src/pine/wfo-active-jobs.js'
import {
  allWfoJobSessions,
  buildWfoJobClaim,
  createWfoJobSession,
  executeWfoJob,
  resetWfoJobSessions,
  seedWfoJobSessionDraft,
  testerEntryKeyFor,
  wfoJobSessionFor,
} from '../apps/web/src/pine/wfo-job-sessions.js'
import { type WfoJobSessionHooks } from '../apps/web/src/pine/wfo-job-session-hooks.interface.js'

// Per-instance optimiser sessions (2027-01-01): the panel used to
// be a singleton — one component held every strategy's draft,
// progress and best record, and one execution handle blocked a
// second job while any job ran (Simon's report: with another
// strategy selected, starting its optimisation was impossible,
// and the shown WFO best block was the previous strategy's).
// These tests pin the shape that replaced it: state keyed by
// instance, a claim that guards only its own instance, one
// on-demand worker pool per execution, and live applies routed
// by the job's own tester entry key.

const baseConfig: WfoConfig = {
  mode: 'expanding',
  cadence: 'month',
  minTrainMonths: 6,
  minTrainBars: 100,
  score: 'stern',
  gate: true,
  dimensions: [{ inputId: 'fastLen', kind: 'int', values: [9, 21] }],
  exclusions: [],
  fixedInputs: [],
  booleanPrePass: [],
  propertiesRef: {},
  tieBreakVersion: 1,
  validation: 'walk-forward',
  search: 'bayesian',
  budget: 10,
  seed: 1,
  preset: 'walk-forward-validation',
}

function job(instanceKey: string, jobId: string): WfoJobRecord {
  return {
    jobId,
    configHash: jobId,
    status: 'running',
    createdAtMs: 1_000,
    updatedAtMs: 1_000,
    context: {
      instanceKey,
      source: 'strategy(...)',
      symbol: 'BTCUSDT',
      timeframe: '60',
      appTimeframe: '1h',
      baseInputs: {},
      properties: {},
      config: baseConfig,
      initialCapital: 10_000,
      strategyTitle: 'EMA',
      dataSource: 'bybit',
      poolSize: 1,
      dataStartMs: 0,
      dataEndMs: 1_000,
      barCount: 10,
    },
    candles: [],
  }
}

function stubHooks(): WfoJobSessionHooks {
  return {
    translate: (key) => key,
    claimLabel: () => 'label',
    apply: () => undefined,
    preview: () => undefined,
    resultSummary: () => undefined,
    isBound: () => false,
    attachFunding: (_job, record) => Promise.resolve(record),
    recordParamRun: () => undefined,
    refreshLists: () => Promise.resolve(),
  }
}

beforeEach(() => {
  resetWfoJobSessions()
})

describe('wfo job sessions registry', () => {
  it('keys state by instance: one session per strategy, independent state', () => {
    const a = wfoJobSessionFor('0:aaa')
    const b = wfoJobSessionFor('0:bbb')
    expect(wfoJobSessionFor('0:aaa')).toBe(a)
    expect(a).not.toBe(b)
    a.record.value = undefined
    a.view.value = 'results'
    a.cadence.value = 'quarter'
    expect(b.view.value).toBe('setup')
    expect(b.cadence.value).toBe('month')
    expect(allWfoJobSessions()).toHaveLength(2)
  })

  it('seeds an execution-shell session draft once, from its own instance', () => {
    const session = createWfoJobSession('0:ccc')
    expect(session.draftSeeded).toBe(false)
    seedWfoJobSessionDraft(session, {
      cadence: 'quarter',
      minTrainMonths: 3,
      score: 'calmar',
      gate: false,
      validation: 'single-window',
      search: 'grid',
      budget: 5,
      seed: 7,
      presetNotice: undefined,
      dimDrafts: [],
      catDrafts: [],
      boolDrafts: [],
      autoFit: [],
      scriptKey: 'hash',
    })
    expect(session.draftSeeded).toBe(true)
    expect(session.cadence.value).toBe('quarter')
    expect(session.scriptKey.value).toBe('hash')
    // A second seed (a later bind of the same instance) never
    // overwrites the draft the user has since edited.
    seedWfoJobSessionDraft(session, {
      cadence: 'month',
      minTrainMonths: 6,
      score: 'stern',
      gate: true,
      validation: 'walk-forward',
      search: 'bayesian',
      budget: 10,
      seed: 1,
      presetNotice: undefined,
      dimDrafts: [],
      catDrafts: [],
      boolDrafts: [],
      autoFit: [],
      scriptKey: 'other',
    })
    expect(session.cadence.value).toBe('quarter')
  })

  it('routes only tester entry keys; other instance keys stay unrouted', () => {
    expect(testerEntryKeyFor('2:instance-9')).toBe('2:instance-9')
    expect(testerEntryKeyFor('BTCUSDT|60|//@version=5')).toBeUndefined()
  })
})

describe('the per-instance job lock', () => {
  it('a claim blocks only its own instance, never another strategy', () => {
    const first = buildWfoJobClaim(job('0:aaa', 'job-a'), 'A')
    expect(first.ok).toBe(true)
    if (!first.ok) return
    // Same instance again: refused, naming the holding claim.
    const again = buildWfoJobClaim(job('0:aaa', 'job-a2'), 'A2')
    expect(again.ok).toBe(false)
    // A different strategy's job claims freely while A is held —
    // the reported defect was exactly this being impossible.
    const other = buildWfoJobClaim(job('0:bbb', 'job-b'), 'B')
    expect(other.ok).toBe(true)
    if (other.ok) {
      releaseWfoJob(other.value.jobId)
    }
    releaseWfoJob(first.value.jobId)
    const afterRelease = buildWfoJobClaim(job('0:aaa', 'job-a3'), 'A3')
    expect(afterRelease.ok).toBe(true)
    if (afterRelease.ok) {
      releaseWfoJob(afterRelease.value.jobId)
    }
  })

  it('a blocked execution notes its own session and leaves other sessions untouched', async () => {
    const sessionA = wfoJobSessionFor('0:aaa')
    const sessionB = wfoJobSessionFor('0:bbb')
    const held = buildWfoJobClaim(job('0:aaa', 'job-held'), 'held')
    expect(held.ok).toBe(true)
    if (!held.ok) return
    await executeWfoJob(
      sessionA,
      job('0:aaa', 'job-blocked'),
      undefined,
      { cancelPreset: false, fresh: true },
      stubHooks(),
    )
    expect(sessionA.jobBlockedNote.value).toBe('tester.wfo.jobBlockedNote')
    expect(sessionA.view.value).toBe('setup')
    expect(sessionB.jobBlockedNote.value).toBeUndefined()
    expect(sessionB.view.value).toBe('setup')
    releaseWfoJob(held.value.jobId)
  })
})

const read = (path: string): string => readFileSync(join(process.cwd(), path), 'utf8')

describe('per-instance routing contracts (source)', () => {
  const SESSIONS = read('apps/web/src/pine/wfo-job-sessions.ts')
  const PANEL = read('apps/web/src/components/wfo-panel.vue')
  const TESTER = read('apps/web/src/components/strategy-tester.vue')
  const BOTTOM = read('apps/web/src/components/bottom-panel.vue')
  const CARD = read('apps/web/src/components/optimiser-best-card.vue')
  const COLUMN = read('apps/web/src/components/optimiser-jobs-column.vue')

  it('each execution takes its own scope on the one shared pool and cancels it at the settle', () => {
    // Replaced contract (2027-01-02): an execution used to spawn a
    // pool of its own per job ('session.pool = new WfoPool(...)')
    // and terminate it at the settle, so two concurrent jobs
    // carried two device-sized pools and every job repaid the
    // workers' startup. Executions now share the one bounded pool
    // and stop by cancelling their own scope.
    expect(SESSIONS).toContain('sharedWfoPool().scoped(claim.value.jobId)')
    expect(SESSIONS).toContain('poolScope.cancel()')
    expect(SESSIONS).not.toContain('new WfoPool(')
  })

  it('live applies route by the job’s own entry key, resolved from the job', () => {
    expect(SESSIONS).toContain('const entryKey = testerEntryKeyFor(job.context.instanceKey)')
    expect(SESSIONS).toContain('hooks.apply(entryKey,')
    expect(SESSIONS).toContain('hooks.resultSummary(entryKey,')
  })

  it('the emit chain carries the entry key from panel to chart view', () => {
    expect(PANEL).toContain(
      'applyInputs: [instanceKey: string | undefined, request: WfoApplyRequest]',
    )
    expect(TESTER).toContain("(key, request) => emit('wfoApplyInputs', key, request)")
    expect(BOTTOM).toContain("emit('testerWfoApplyInputs', key ?? active.key, request)")
  })

  it('the panel rebinds its session when the shown strategy changes', () => {
    expect(PANEL).toContain('watch(_instanceKey, (key) => {')
    expect(PANEL).toContain('wfoJobSessionFor(key, buildSessionDraft)')
  })

  it('the jobs column disables resume only for the row whose own job executes', () => {
    expect(COLUMN).toContain('executingJobIds: readonly string[]')
    expect(COLUMN).toContain(':disabled="entryExecuting(entry)"')
    expect(COLUMN).not.toContain('activeJobId')
    expect(PANEL).toContain(':executing-job-ids="_executingJobIds"')
  })

  it('the best card offers a new job where the redundant apply stood, for applied winners', () => {
    expect(CARD).toContain('data-testid="optimiser-new-job"')
    expect(CARD).toContain("t('tester.wfo.optimiser.newJobButton')")
    expect(CARD).toContain("emit('newJob')")
    // The manual apply remains, for the not-yet-applied winner.
    expect(CARD).toContain('data-testid="optimiser-apply-best"')
    expect(PANEL).toContain(':applied="_recordProvenance === \'run\'"')
    expect(PANEL).toContain('@new-job="startNewJobFromCard"')
  })
})

describe('legend name priority (source)', () => {
  const CHART_PANE = read('apps/web/src/components/chart-pane.vue')
  const SUB_PANE = read('apps/web/src/components/sub-pane-chart.vue')

  it('the main-pane legend name is not hard-capped and carries the full name as its title', () => {
    expect(CHART_PANE).not.toContain('max-w-[45%]')
    expect(CHART_PANE).toContain(':title="inst.result.meta?.title ?? inst.study.name"')
    expect(CHART_PANE).toContain(
      'class="pointer-events-auto min-w-0 shrink cursor-pointer truncate"',
    )
  })

  it('the sub-pane legend name follows the same rule', () => {
    expect(SUB_PANE).not.toContain('max-w-[45%]')
    expect(SUB_PANE).toContain('<span class="min-w-0 shrink truncate" :title="props.title">')
    expect(SUB_PANE).toContain('flex: 1 1 0%;')
  })
})
