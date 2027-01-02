import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { err, ok } from 'super-result'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { HttpProblem } from '../apps/server/src/http/http-problem.js'
import { createPaperDatabase, migratePaperDatabase } from '../apps/server/src/paper/paper-db.js'
import { type PaperDatabase } from '../apps/server/src/paper/paper-database.type.js'
import { PaperInstanceEntity } from '../apps/server/src/paper/paper-instance-entity.js'
import { PaperService } from '../apps/server/src/paper/paper-service.js'

const STRATEGY_SOURCE = `//@version=5
strategy("Paper Service Fixture", overlay=true, initial_capital=5000)
if ta.crossover(ta.ema(close, 9), ta.ema(close, 21))
    strategy.entry("Long", strategy.long)
`

const STUDY_SOURCE = `//@version=5
indicator("Paper Study Fixture", overlay=true)
plot(close)
`

const BROKEN_SOURCE = `//@version=5
strategy("Broken", overlay=true)
this is not pine at all {{{
`

const scripts = new Map<number, { name: string; source: string }>([
  [1, { name: 'Paper Service Fixture', source: STRATEGY_SOURCE }],
  [2, { name: 'Paper Study Fixture', source: STUDY_SOURCE }],
  [3, { name: 'Broken', source: BROKEN_SOURCE }],
])

const scriptSource = {
  async getScript(_userId: number, scriptId: number) {
    const script = scripts.get(scriptId)
    if (script === undefined) {
      return err(new HttpProblem(404, 'Script Not Found', 'No script with this id exists.'))
    }
    return ok(script)
  },
}

let dir: string
let db: PaperDatabase

function makeService(
  caps?: Partial<{ maxRunningPerUser: number; maxRunningGlobal: number }>,
): PaperService {
  return new PaperService(db, scriptSource, {
    maxRunningPerUser: caps?.maxRunningPerUser ?? 5,
    maxInstancesPerUser: 25,
    maxRunningGlobal: caps?.maxRunningGlobal ?? 200,
    warmupBars: 1000,
  })
}

const baseRequest = {
  symbolId: 'BTCUSDT',
  source: 'bybit',
  timeframe: '1h',
} as const

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'dachart-paper-service-test-'))
  db = createPaperDatabase(`file:${join(dir, 'paper.db')}`)
  await migratePaperDatabase(db)
})

afterAll(async () => {
  await db.destroy()
  rmSync(dir, { recursive: true, force: true })
})

describe('paper instance creation', () => {
  it('creates a stopped instance at its declared capital', async () => {
    const service = makeService()
    const created = await service.create(11, { ...baseRequest, scriptId: '1' })
    if (!created.ok) {
      throw new Error(`create failed: ${created.error.detail}`)
    }
    expect(created.value.status).toBe('stopped')
    expect(created.value.capital).toBe(5000)
    expect(created.value.cash).toBe(5000)
    expect(created.value.equity).toBe(5000)
    expect(created.value.name).toBe('Paper Service Fixture')
  })

  it('refuses a study: strategies only (spec §7.4)', async () => {
    const service = makeService()
    const created = await service.create(11, { ...baseRequest, scriptId: '2' })
    expect(created.ok).toBe(false)
    if (!created.ok) {
      expect(created.error.status).toBe(422)
    }
  })

  it('refuses a script that does not compile', async () => {
    const service = makeService()
    const created = await service.create(11, { ...baseRequest, scriptId: '3' })
    expect(created.ok).toBe(false)
    if (!created.ok) {
      expect(created.error.status).toBe(422)
    }
  })

  it('refuses a source without a funding feed', async () => {
    const service = makeService()
    // Bitfinex is the feedless source: it serves no settled funding
    // series, so it stays out of FUNDING_SOURCES on purpose.
    const created = await service.create(11, { ...baseRequest, scriptId: '1', source: 'bitfinex' })
    expect(created.ok).toBe(false)
    if (!created.ok) {
      expect(created.error.status).toBe(422)
    }
  })

  it('refuses the 1m timeframe the spec excludes', async () => {
    const service = makeService()
    const created = await service.create(11, { ...baseRequest, scriptId: '1', timeframe: '1m' })
    expect(created.ok).toBe(false)
    if (!created.ok) {
      expect(created.error.status).toBe(400)
    }
  })
})

describe('running caps (spec §8.6)', () => {
  it('refuses the sixth concurrent start for one user', async () => {
    const service = makeService()
    const ids: string[] = []
    for (let i = 0; i < 6; i += 1) {
      const created = await service.create(21, { ...baseRequest, scriptId: '1' })
      if (!created.ok) {
        throw new Error('create failed')
      }
      ids.push(created.value.id)
    }
    for (const id of ids.slice(0, 5)) {
      const started = await service.start(21, id)
      expect(started.ok).toBe(true)
    }
    const sixth = await service.start(21, ids[5] as string)
    expect(sixth.ok).toBe(false)
    if (!sixth.ok) {
      expect(sixth.error.status).toBe(409)
    }
    // Creation is not the cap: a seventh instance may exist stopped.
    const extra = await service.create(21, { ...baseRequest, scriptId: '1' })
    expect(extra.ok).toBe(true)
  })

  it('refuses a start past the global cap, for any user', async () => {
    // A fresh database: the global cap counts every user's running
    // instances, including ones earlier tests left running.
    const isolatedDb = createPaperDatabase(`file:${join(dir, 'paper-global.db')}`)
    await migratePaperDatabase(isolatedDb)
    const service = new PaperService(isolatedDb, scriptSource, {
      maxRunningPerUser: 5,
      maxInstancesPerUser: 25,
      maxRunningGlobal: 1,
      warmupBars: 1000,
    })
    const first = await service.create(31, { ...baseRequest, scriptId: '1' })
    const second = await service.create(32, { ...baseRequest, scriptId: '1' })
    if (!first.ok || !second.ok) {
      throw new Error('create failed')
    }
    expect((await service.start(31, first.value.id)).ok).toBe(true)
    const refused = await service.start(32, second.value.id)
    expect(refused.ok).toBe(false)
    if (!refused.ok) {
      expect(refused.error.status).toBe(409)
    }
    await isolatedDb.destroy()
  })
})

describe('lifecycle', () => {
  it('pauses, resumes, stops terminally, and deletes with its ledger', async () => {
    const service = makeService()
    const created = await service.create(41, { ...baseRequest, scriptId: '1' })
    if (!created.ok) {
      throw new Error('create failed')
    }
    const id = created.value.id
    expect((await service.start(41, id)).ok).toBe(true)
    const paused = await service.pause(41, id)
    if (!paused.ok) {
      throw new Error('pause failed')
    }
    expect(paused.value.status).toBe('paused')
    const resumed = await service.start(41, id)
    if (!resumed.ok) {
      throw new Error('resume failed')
    }
    expect(resumed.value.status).toBe('running')
    const stopped = await service.stop(41, id)
    if (!stopped.ok) {
      throw new Error('stop failed')
    }
    expect(stopped.value.status).toBe('stopped')
    // Stop is terminal in this milestone: starting again is refused.
    expect((await service.start(41, id)).ok).toBe(false)
    expect((await service.remove(41, id)).ok).toBe(true)
    expect((await service.detail(41, id)).ok).toBe(false)
  })

  it("hides other users' instances", async () => {
    const service = makeService()
    const created = await service.create(51, { ...baseRequest, scriptId: '1' })
    if (!created.ok) {
      throw new Error('create failed')
    }
    expect((await service.detail(52, created.value.id)).ok).toBe(false)
    const { instances } = await service.list(52)
    expect(instances.some((instance) => instance.id === created.value.id)).toBe(false)
  })
})

describe('wind-down stop (spec §12.2)', () => {
  it('stops a flat running instance immediately', async () => {
    const service = makeService()
    const created = await service.create(61, { ...baseRequest, scriptId: '1' })
    if (!created.ok) {
      throw new Error('create failed')
    }
    const id = created.value.id
    expect((await service.start(61, id)).ok).toBe(true)
    const stopped = await service.stop(61, id)
    if (!stopped.ok) {
      throw new Error('stop failed')
    }
    expect(stopped.value.status).toBe('stopped')
    expect(stopped.value.stoppedAt).not.toBeNull()
    const detail = await service.detail(61, id)
    if (!detail.ok) {
      throw new Error('detail failed')
    }
    expect(detail.value.events.some((event) => event.type === 'stopping')).toBe(true)
    expect(detail.value.events.some((event) => event.type === 'stopped')).toBe(true)
  })

  it('holds an instance with an open position in stopping until the exit books', async () => {
    const service = makeService()
    const created = await service.create(62, { ...baseRequest, scriptId: '1' })
    if (!created.ok) {
      throw new Error('create failed')
    }
    const id = created.value.id
    expect((await service.start(62, id)).ok).toBe(true)
    // A booked open position, as an evaluation would have left it.
    await db.getRepository(PaperInstanceEntity).update(
      { id },
      {
        positionJson: JSON.stringify({
          direction: 'long',
          qty: 0.5,
          avgPrice: 100,
          entryTimeMs: 1_700_000_000_000,
          entryBarMs: 1_700_000_000_000,
          intentId: `${id}:open:1700000000000`,
        }),
      },
    )
    const stopping = await service.stop(62, id)
    if (!stopping.ok) {
      throw new Error('stop failed')
    }
    expect(stopping.value.status).toBe('stopping')
    expect(stopping.value.stoppedAt).toBeNull()
    expect(stopping.value.position).not.toBeNull()
    // The wind-down is one-way: no restart, no pause, stop is a no-op.
    const restart = await service.start(62, id)
    expect(restart.ok).toBe(false)
    if (!restart.ok) {
      expect(restart.error.status).toBe(409)
    }
    const paused = await service.pause(62, id)
    if (!paused.ok) {
      throw new Error('pause failed')
    }
    expect(paused.value.status).toBe('stopping')
    const again = await service.stop(62, id)
    if (!again.ok) {
      throw new Error('second stop failed')
    }
    expect(again.value.status).toBe('stopping')
    // The evaluator still owes this instance its evaluations.
    const active = await service.listRunning()
    expect(active.some((row) => row.id === id)).toBe(true)
    expect(await service.listActiveTimeframes()).toContain('1h')
  })
})

describe('start-time watermark (spec §4.3)', () => {
  it("initialises the watermark at start, from the provider's latest closed bar", async () => {
    const mark = 1_700_000_900_000
    const service = new PaperService(
      db,
      scriptSource,
      {
        maxRunningPerUser: 5,
        maxInstancesPerUser: 25,
        maxRunningGlobal: 200,
        warmupBars: 1000,
      },
      { latestClosedBarMs: async () => mark },
    )
    const created = await service.create(71, { ...baseRequest, scriptId: '1' })
    if (!created.ok) {
      throw new Error('create failed')
    }
    const id = created.value.id
    const started = await service.start(71, id)
    if (!started.ok) {
      throw new Error('start failed')
    }
    expect(started.value.lastEvaluatedBarMs).toBe(mark)
    const row = await db.getRepository(PaperInstanceEntity).findOne({ where: { id } })
    expect(row?.startedBarMs).toBe(mark)
    // A resume must not move the floor: the paused interval replays.
    expect((await service.pause(71, id)).ok).toBe(true)
    const resumed = await service.start(71, id)
    if (!resumed.ok) {
      throw new Error('resume failed')
    }
    expect(resumed.value.lastEvaluatedBarMs).toBe(mark)
  })

  it('falls back to the first evaluation when no closed bar can be named', async () => {
    const service = new PaperService(
      db,
      scriptSource,
      {
        maxRunningPerUser: 5,
        maxInstancesPerUser: 25,
        maxRunningGlobal: 200,
        warmupBars: 1000,
      },
      { latestClosedBarMs: async () => null },
    )
    const created = await service.create(72, { ...baseRequest, scriptId: '1' })
    if (!created.ok) {
      throw new Error('create failed')
    }
    const started = await service.start(72, created.value.id)
    if (!started.ok) {
      throw new Error('start failed')
    }
    expect(started.value.lastEvaluatedBarMs).toBeNull()
  })
})

describe('editing before start (spec §11 Phase 1.5)', () => {
  it('edits inputs and properties, and follows a capital edit with the cash basis', async () => {
    const service = makeService()
    const created = await service.create(81, { ...baseRequest, scriptId: '1' })
    if (!created.ok) {
      throw new Error('create failed')
    }
    const id = created.value.id
    const updated = await service.update(81, id, {
      inputs: { Length: 14 },
      properties: { initial_capital: 7500, commission_value: 0.1 },
    })
    if (!updated.ok) {
      throw new Error('update failed')
    }
    expect(updated.value.capital).toBe(7500)
    expect(updated.value.cash).toBe(7500)
    const row = await db.getRepository(PaperInstanceEntity).findOne({ where: { id } })
    expect(JSON.parse(row?.inputs ?? '{}')).toEqual({ Length: 14 })
    expect(JSON.parse(row?.properties ?? '{}')).toEqual({
      initial_capital: 7500,
      commission_value: 0.1,
    })
  })

  it('refuses edits once the instance has started', async () => {
    const service = makeService()
    const created = await service.create(82, { ...baseRequest, scriptId: '1' })
    if (!created.ok) {
      throw new Error('create failed')
    }
    const id = created.value.id
    expect((await service.start(82, id)).ok).toBe(true)
    const refused = await service.update(82, id, { properties: { initial_capital: 1 } })
    expect(refused.ok).toBe(false)
    if (!refused.ok) {
      expect(refused.error.status).toBe(409)
    }
  })
})

describe('CSV export (spec §7.3)', () => {
  it('produces the tester-shaped blocks with the execution disclosure', async () => {
    const service = makeService()
    const created = await service.create(91, { ...baseRequest, scriptId: '1' })
    if (!created.ok) {
      throw new Error('create failed')
    }
    const exported = await service.exportCsv(91, created.value.id)
    if (!exported.ok) {
      throw new Error('export failed')
    }
    expect(exported.value.filename).toMatch(/^dachart-paper-.*\.csv$/)
    const csv = exported.value.content
    expect(csv).toContain('DaChart Paper Trading export')
    expect(csv).toContain('Strategy,Paper Service Fixture')
    expect(csv).toContain('Symbol,BTCUSDT')
    expect(csv).toContain('Summary')
    expect(csv).toContain('Disclosure')
    expect(csv).toContain("Closed candles only; entries fill at the next bar's open")
    expect(csv).toContain(
      'Entry time (UTC),Exit time (UTC),Side,Entry price,Exit price,Qty,R,PnL,Funding',
    )
    expect(csv.endsWith('\n')).toBe(true)
  })

  it("refuses to export another user's instance", async () => {
    const service = makeService()
    const created = await service.create(92, { ...baseRequest, scriptId: '1' })
    if (!created.ok) {
      throw new Error('create failed')
    }
    expect((await service.exportCsv(93, created.value.id)).ok).toBe(false)
  })
})
