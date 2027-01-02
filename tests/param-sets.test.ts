// Parameter sets (Simon's Variante C, 2027-01-01): the account's
// run history stores WINNERS only, keeps the last 20 runs per
// script, dedupes a re-uploaded run, and never leaks across
// accounts; named sets are creatable, renameable and deletable
// while history entries refuse both; the client-side payload
// builder takes a run's winner by the apply-target rule; and the
// apply helpers write exactly the declared inputs a set carries,
// with the deviation check that drives the modified hint.

import { beforeAll, describe, expect, it } from 'vitest'

import { createDatabase, epochSecondsNow, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { UserEntity } from '../apps/server/src/db/user-entity.js'
import {
  PARAM_SET_RUN_RETENTION,
  ParamSetService,
} from '../apps/server/src/workspace/param-set-service.js'
import { paramSetInputsSchema } from '../packages/shared/src/param-set-inputs.js'
import {
  saveParamRunRequestSchema,
  type SaveParamRunRequest,
} from '../packages/shared/src/save-param-run-request.js'
import { type PineInputView } from '../packages/shared/src/pine-input-view.interface.js'
import { type WfoPersistedTrial } from '../packages/shared/src/wfo-persisted-trial.interface.js'
import { type WfoRunRecord } from '../packages/shared/src/wfo-run-record.interface.js'
import {
  appTimeframeForPine,
  namedSetRequestFromTrial,
  paramRunFromRecord,
  paramSetApplyValues,
  paramSetDeviations,
} from '../apps/web/src/pine/param-set-history.js'

let db: Database
let service: ParamSetService
let userA = 0
let userB = 0

const SCRIPT_KEY = 'a'.repeat(64)
const OTHER_SCRIPT_KEY = 'b'.repeat(64)

function runRequest(overrides: Partial<SaveParamRunRequest> = {}): SaveParamRunRequest {
  return {
    runKey: 'cfg@1000',
    scriptKey: SCRIPT_KEY,
    scriptTitle: 'QQE Strategy',
    runType: 'optimisation',
    symbol: 'BTCUSDT',
    timeframe: '1h',
    scoreKind: 'stern',
    score: 42.3,
    closedTrades: 57,
    inputs: { rsiLen: 21, qqeFactor: 4.2 },
    runAtMs: 1_000,
    ...overrides,
  }
}

beforeAll(async () => {
  db = createDatabase(':memory:')
  await migrateDatabase(db)
  service = new ParamSetService(db)
  const now = epochSecondsNow()
  const users = db.getRepository(UserEntity)
  const inserted = await users.save([
    users.create({ email: 'a@example.com', passwordHash: 'x', createdAt: now, updatedAt: now }),
    users.create({ email: 'b@example.com', passwordHash: 'x', createdAt: now, updatedAt: now }),
  ])
  userA = inserted[0]?.id ?? 0
  userB = inserted[1]?.id ?? 0
})

describe('ParamSetService run history', () => {
  it('stores a run winner and lists it back with its origin fields', async () => {
    const { record, created } = await service.recordRun(userA, runRequest())
    expect(created).toBe(true)
    expect(record.inputs).toEqual({ rsiLen: 21, qqeFactor: 4.2 })
    const listed = await service.listForScript(userA, SCRIPT_KEY)
    expect(listed.runs).toHaveLength(1)
    expect(listed.runs[0]?.symbol).toBe('BTCUSDT')
    expect(listed.runs[0]?.score).toBe(42.3)
    expect(listed.runs[0]?.runType).toBe('optimisation')
    expect(listed.sets).toHaveLength(0)
  })

  it('dedupes a re-uploaded run by its run key', async () => {
    const again = await service.recordRun(userA, runRequest())
    expect(again.created).toBe(false)
    const listed = await service.listForScript(userA, SCRIPT_KEY)
    expect(listed.runs).toHaveLength(1)
  })

  it('keeps only the newest 20 runs per script', async () => {
    for (let i = 0; i < PARAM_SET_RUN_RETENTION + 1; i++) {
      await service.recordRun(userB, runRequest({ runKey: `cfg@${2000 + i}`, runAtMs: 2000 + i }))
    }
    const listed = await service.listForScript(userB, SCRIPT_KEY)
    expect(listed.runs).toHaveLength(PARAM_SET_RUN_RETENTION)
    // Newest first, and the oldest run (runAtMs 2000) fell out.
    expect(listed.runs[0]?.runAtMs).toBe(2000 + PARAM_SET_RUN_RETENTION)
    expect(listed.runs.some((run) => run.runAtMs === 2000)).toBe(false)
  })

  it('never leaks runs or sets across accounts or scripts', async () => {
    const otherUser = await service.listForScript(userB, OTHER_SCRIPT_KEY)
    expect(otherUser.runs).toHaveLength(0)
    const otherScript = await service.listForScript(userA, OTHER_SCRIPT_KEY)
    expect(otherScript.runs).toHaveLength(0)
  })
})

describe('ParamSetService named sets', () => {
  it('creates, renames and deletes a named set', async () => {
    const created = await service.createNamed(userA, {
      scriptKey: SCRIPT_KEY,
      scriptTitle: 'QQE Strategy',
      name: 'Konservativ',
      symbol: 'BTCUSDT',
      timeframe: '1h',
      scoreKind: 'stern',
      score: 38.1,
      closedTrades: 44,
      inputs: { rsiLen: 18 },
      runAtMs: 900,
    })
    expect(created.ok).toBe(true)
    if (!created.ok) {
      return
    }
    const renamed = await service.rename(userA, created.value.id, 'Vorsichtig')
    expect(renamed.ok).toBe(true)
    if (renamed.ok) {
      expect(renamed.value.name).toBe('Vorsichtig')
    }
    const removed = await service.remove(userA, created.value.id)
    expect(removed.ok).toBe(true)
    const listed = await service.listForScript(userA, SCRIPT_KEY)
    expect(listed.sets).toHaveLength(0)
  })

  it('refuses to rename or delete a history entry, and to touch another account’s set', async () => {
    const listed = await service.listForScript(userA, SCRIPT_KEY)
    const runId = listed.runs[0]?.id ?? 0
    const renamedRun = await service.rename(userA, runId, 'Nope')
    expect(renamedRun.ok).toBe(false)
    if (!renamedRun.ok) {
      expect(renamedRun.error.status).toBe(404)
    }
    const removedRun = await service.remove(userA, runId)
    expect(removedRun.ok).toBe(false)

    const created = await service.createNamed(userB, {
      scriptKey: SCRIPT_KEY,
      scriptTitle: 'QQE Strategy',
      name: 'Fremd',
      symbol: 'ETHUSDT',
      timeframe: '4h',
      scoreKind: 'calmar',
      score: null,
      closedTrades: null,
      inputs: { rsiLen: 30 },
      runAtMs: 800,
    })
    expect(created.ok).toBe(true)
    if (!created.ok) {
      return
    }
    const foreignRemove = await service.remove(userA, created.value.id)
    expect(foreignRemove.ok).toBe(false)
  })

  it('rejects an empty or over-long set name', async () => {
    const created = await service.createNamed(userA, {
      scriptKey: SCRIPT_KEY,
      scriptTitle: 'QQE Strategy',
      name: 'x'.repeat(61),
      symbol: 'BTCUSDT',
      timeframe: '1h',
      scoreKind: 'stern',
      score: 1,
      closedTrades: 1,
      inputs: {},
      runAtMs: 1,
    })
    expect(created.ok).toBe(false)
    if (!created.ok) {
      expect(created.error.status).toBe(400)
    }
  })
})

describe('parameter-set wire contract', () => {
  it('accepts a flat input record and rejects nested values', () => {
    expect(paramSetInputsSchema.safeParse({ a: 1, b: 'x', c: true }).success).toBe(true)
    expect(paramSetInputsSchema.safeParse({ a: { nested: 1 } }).success).toBe(false)
    expect(paramSetInputsSchema.safeParse({ a: [1, 2] }).success).toBe(false)
  })

  it('validates a run payload end to end', () => {
    expect(saveParamRunRequestSchema.safeParse(runRequest()).success).toBe(true)
    expect(saveParamRunRequestSchema.safeParse({ ...runRequest(), runType: 'grid' }).success).toBe(
      false,
    )
    expect(saveParamRunRequestSchema.safeParse({ ...runRequest(), scriptKey: '' }).success).toBe(
      false,
    )
  })
})

function fixtureRecord(overrides: Record<string, unknown> = {}): WfoRunRecord {
  return {
    configHash: 'cfg',
    createdAtMs: 1_767_225_600_000,
    strategyTitle: 'QQE Strategy',
    scriptSourceHash: SCRIPT_KEY,
    symbol: 'BTCUSDT',
    timeframe: '60',
    coverage: 'complete',
    foldsTotal: 1,
    config: { score: 'stern', validation: 'single-window', search: 'bayesian' },
    baseInputs: { rsiLen: 14, qqeFactor: 5 },
    stitched: { closedTrades: 61 },
    folds: [
      {
        index: 0,
        winnerInputs: { rsiLen: 21, qqeFactor: 4.2 },
        winnerVaried: { rsiLen: 21 },
        trainScore: 42.3,
        trials: [
          { varied: { rsiLen: 21 }, score: 42.3, metrics: { closedTrades: 57 } },
          { varied: { rsiLen: 18 }, score: 30.0, metrics: { closedTrades: 40 } },
        ],
      },
    ],
    ...overrides,
  } as unknown as WfoRunRecord
}

describe('paramRunFromRecord', () => {
  it('takes a single-window run’s winner, score and winner trade count', () => {
    const request = paramRunFromRecord(fixtureRecord())
    expect(request).toBeDefined()
    expect(request?.runType).toBe('optimisation')
    expect(request?.inputs).toEqual({ rsiLen: 21, qqeFactor: 4.2 })
    expect(request?.score).toBe(42.3)
    expect(request?.closedTrades).toBe(57)
    expect(request?.timeframe).toBe('1h')
    expect(request?.runKey).toBe('cfg@1767225600000')
    expect(request?.scriptKey).toBe(SCRIPT_KEY)
  })

  it('takes a walk-forward run’s final fold winner', () => {
    const record = fixtureRecord({
      config: { score: 'stern', validation: 'walk-forward', search: 'bayesian' },
      folds: [
        {
          index: 0,
          winnerInputs: { rsiLen: 10 },
          winnerVaried: { rsiLen: 10 },
          trainScore: 5,
          trials: undefined,
        },
        {
          index: 1,
          winnerInputs: { rsiLen: 34 },
          winnerVaried: { rsiLen: 34 },
          trainScore: 12.5,
          trials: undefined,
        },
      ],
    })
    const request = paramRunFromRecord(record)
    expect(request?.runType).toBe('walk-forward')
    expect(request?.inputs).toEqual({ rsiLen: 34 })
    expect(request?.score).toBe(12.5)
    // No retained winner trial: the stitched count stands in.
    expect(request?.closedTrades).toBe(61)
  })

  it('stores nothing for a cancelled run or a run without a winner', () => {
    expect(paramRunFromRecord(fixtureRecord({ coverage: 'cancelled' }))).toBeUndefined()
    const noWinner = fixtureRecord({
      folds: [
        { index: 0, winnerInputs: null, winnerVaried: null, trainScore: null, trials: undefined },
      ],
    })
    expect(paramRunFromRecord(noWinner)).toBeUndefined()
  })

  it('converts Pine timeframe spellings to the app’s', () => {
    expect(appTimeframeForPine('60')).toBe('1h')
    expect(appTimeframeForPine('D')).toBe('1d')
    expect(appTimeframeForPine('240')).toBe('4h')
    expect(appTimeframeForPine('15')).toBe('15m')
  })
})

describe('namedSetRequestFromTrial', () => {
  it('merges the candidate’s varied values over the run’s base inputs', () => {
    const trial = {
      varied: { rsiLen: 18 },
      score: 30,
      metrics: { closedTrades: 40 },
    } as unknown as WfoPersistedTrial
    const request = namedSetRequestFromTrial(fixtureRecord(), trial, 'Mein Set')
    expect(request?.inputs).toEqual({ rsiLen: 18, qqeFactor: 5 })
    expect(request?.name).toBe('Mein Set')
    expect(request?.score).toBe(30)
  })

  it('refuses a record without base inputs', () => {
    const trial = { varied: {}, score: 1 } as unknown as WfoPersistedTrial
    expect(
      namedSetRequestFromTrial(fixtureRecord({ baseInputs: undefined }), trial, 'X'),
    ).toBeUndefined()
  })
})

const DECLARED: readonly PineInputView[] = [
  { id: 'rsiLen', title: 'RSI', type: 'int', currentValue: 14, defval: 14 },
  { id: 'qqeFactor', title: 'QQE', type: 'float', currentValue: 5, defval: 5 },
  { id: 'mode', title: 'Mode', type: 'string', currentValue: 'A', defval: 'A' },
] as unknown as readonly PineInputView[]

describe('apply helpers (load-last and the modified hint)', () => {
  it('apply values cover exactly the declared inputs the set carries', () => {
    const values = paramSetApplyValues(DECLARED, { rsiLen: 21, gone: 1 })
    expect(values).toEqual({ rsiLen: 21 })
  })

  it('no deviation right after applying; one manual edit deviates', () => {
    const setInputs = { rsiLen: 21, qqeFactor: 4.2 }
    const applied = paramSetApplyValues(DECLARED, setInputs)
    expect(paramSetDeviations(setInputs, applied, DECLARED)).toEqual([])
    const edited = { ...applied, rsiLen: 22 }
    expect(paramSetDeviations(setInputs, edited, DECLARED)).toEqual(['rsiLen'])
  })

  it('a value the set does not carry cannot deviate', () => {
    const setInputs = { rsiLen: 21 }
    expect(paramSetDeviations(setInputs, { rsiLen: 21, mode: 'B' }, DECLARED)).toEqual([])
  })
})
