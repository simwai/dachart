import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { err, ok } from "super-result"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { HttpProblem } from "../src/server/errors.js"
import {
  createPaperDatabase,
  migratePaperDatabase,
  type PaperDatabase,
} from "../src/server/paper/paper-db.js"
import { PaperService } from "../src/server/paper/paper-service.js"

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
  [1, { name: "Paper Service Fixture", source: STRATEGY_SOURCE }],
  [2, { name: "Paper Study Fixture", source: STUDY_SOURCE }],
  [3, { name: "Broken", source: BROKEN_SOURCE }],
])

const scriptSource = {
  async getScript(_userId: number, scriptId: number) {
    const script = scripts.get(scriptId)
    if (script === undefined) {
      return err(new HttpProblem(404, "Script Not Found", "No script with this id exists."))
    }
    return ok(script)
  },
}

let dir: string
let db: PaperDatabase

function makeService(caps?: Partial<{ maxRunningPerUser: number; maxRunningGlobal: number }>) {
  return new PaperService(db, scriptSource, {
    maxRunningPerUser: caps?.maxRunningPerUser ?? 5,
    maxInstancesPerUser: 25,
    maxRunningGlobal: caps?.maxRunningGlobal ?? 200,
    warmupBars: 1000,
  })
}

const baseRequest = {
  symbolId: "BTCUSDT",
  source: "bybit",
  timeframe: "1h",
} as const

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "dachart-paper-service-test-"))
  db = createPaperDatabase(`file:${join(dir, "paper.db")}`)
  await migratePaperDatabase(db)
})

afterAll(async () => {
  await db.destroy()
  rmSync(dir, { recursive: true, force: true })
})

describe("paper instance creation", () => {
  it("creates a stopped instance at its declared capital", async () => {
    const service = makeService()
    const created = await service.create(11, { ...baseRequest, scriptId: "1" })
    if (!created.ok) {
      throw new Error(`create failed: ${created.error.message}`)
    }
    expect(created.value.status).toBe("stopped")
    expect(created.value.capital).toBe(5000)
    expect(created.value.cash).toBe(5000)
    expect(created.value.equity).toBe(5000)
    expect(created.value.name).toBe("Paper Service Fixture")
  })

  it("refuses a study: strategies only (spec §7.4)", async () => {
    const service = makeService()
    const created = await service.create(11, { ...baseRequest, scriptId: "2" })
    expect(created.ok).toBe(false)
    if (!created.ok) {
      expect(created.error.status).toBe(422)
    }
  })

  it("refuses a script that does not compile", async () => {
    const service = makeService()
    const created = await service.create(11, { ...baseRequest, scriptId: "3" })
    expect(created.ok).toBe(false)
    if (!created.ok) {
      expect(created.error.status).toBe(422)
    }
  })

  it("refuses a source without a funding feed", async () => {
    const service = makeService()
    const created = await service.create(11, { ...baseRequest, scriptId: "1", source: "binance" })
    expect(created.ok).toBe(false)
    if (!created.ok) {
      expect(created.error.status).toBe(422)
    }
  })

  it("refuses the 1m timeframe the spec excludes", async () => {
    const service = makeService()
    const created = await service.create(11, { ...baseRequest, scriptId: "1", timeframe: "1m" })
    expect(created.ok).toBe(false)
    if (!created.ok) {
      expect(created.error.status).toBe(400)
    }
  })
})

describe("running caps (spec §8.6)", () => {
  it("refuses the sixth concurrent start for one user", async () => {
    const service = makeService()
    const ids: string[] = []
    for (let i = 0; i < 6; i += 1) {
      const created = await service.create(21, { ...baseRequest, scriptId: "1" })
      if (!created.ok) {
        throw new Error("create failed")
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
    const extra = await service.create(21, { ...baseRequest, scriptId: "1" })
    expect(extra.ok).toBe(true)
  })

  it("refuses a start past the global cap, for any user", async () => {
    // A fresh database: the global cap counts every user's running
    // instances, including ones earlier tests left running.
    const isolatedDb = createPaperDatabase(`file:${join(dir, "paper-global.db")}`)
    await migratePaperDatabase(isolatedDb)
    const service = new PaperService(isolatedDb, scriptSource, {
      maxRunningPerUser: 5,
      maxInstancesPerUser: 25,
      maxRunningGlobal: 1,
      warmupBars: 1000,
    })
    const first = await service.create(31, { ...baseRequest, scriptId: "1" })
    const second = await service.create(32, { ...baseRequest, scriptId: "1" })
    if (!first.ok || !second.ok) {
      throw new Error("create failed")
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

describe("lifecycle", () => {
  it("pauses, resumes, stops terminally, and deletes with its ledger", async () => {
    const service = makeService()
    const created = await service.create(41, { ...baseRequest, scriptId: "1" })
    if (!created.ok) {
      throw new Error("create failed")
    }
    const id = created.value.id
    expect((await service.start(41, id)).ok).toBe(true)
    const paused = await service.pause(41, id)
    if (!paused.ok) {
      throw new Error("pause failed")
    }
    expect(paused.value.status).toBe("paused")
    const resumed = await service.start(41, id)
    if (!resumed.ok) {
      throw new Error("resume failed")
    }
    expect(resumed.value.status).toBe("running")
    const stopped = await service.stop(41, id)
    if (!stopped.ok) {
      throw new Error("stop failed")
    }
    expect(stopped.value.status).toBe("stopped")
    // Stop is terminal in this milestone: starting again is refused.
    expect((await service.start(41, id)).ok).toBe(false)
    expect((await service.remove(41, id)).ok).toBe(true)
    expect((await service.detail(41, id)).ok).toBe(false)
  })

  it("hides other users' instances", async () => {
    const service = makeService()
    const created = await service.create(51, { ...baseRequest, scriptId: "1" })
    if (!created.ok) {
      throw new Error("create failed")
    }
    expect((await service.detail(52, created.value.id)).ok).toBe(false)
    const { instances } = await service.list(52)
    expect(instances.some((instance) => instance.id === created.value.id)).toBe(false)
  })
})
