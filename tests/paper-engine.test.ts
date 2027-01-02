import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { err, ok, type Result } from 'super-result'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { FundingRatePoint } from '../packages/shared/src/api-types.js'
import type { Candle } from '../packages/shared/src/candle.interface.js'
import { computeFundingReport } from '../packages/shared/src/funding.js'
import { PINE_PROTOCOL_VERSION, toPineTimeframe } from '../packages/shared/src/pine.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'
import { HttpProblem } from '../apps/server/src/http/http-problem.js'
import { nextCloseDelayMs, PaperEvaluator } from '../apps/server/src/paper/paper-evaluator.js'
import { PaperInstanceEntity } from '../apps/server/src/paper/paper-instance-entity.js'
import { createPaperDatabase, migratePaperDatabase } from '../apps/server/src/paper/paper-db.js'
import { type PaperDatabase } from '../apps/server/src/paper/paper-database.type.js'
import { PaperService } from '../apps/server/src/paper/paper-service.js'

const STEP_MS = 900_000 // 15m
const BAR_COUNT = 240
const FIRST_BAR_MS = 1_700_000_000_000 - (1_700_000_000_000 % STEP_MS)

const STRATEGY_SOURCE = `//@version=5
strategy("Paper Fixture EMA Cross", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=100, pyramiding=0)
fast = ta.ema(close, 9)
slow = ta.ema(close, 21)
if ta.crossover(fast, slow)
    strategy.entry("Long", strategy.long)
if ta.crossunder(fast, slow)
    strategy.entry("Short", strategy.short)
`

function fixtureCandles(): Candle[] {
  const candles: Candle[] = []
  for (let i = 0; i < BAR_COUNT; i += 1) {
    const close = 100 + 22 * Math.sin(i / 16) + i * 0.03
    const open = i === 0 ? close : (candles[i - 1] as Candle).close
    candles.push({
      timeMs: FIRST_BAR_MS + i * STEP_MS,
      open,
      high: Math.max(open, close) + 0.4,
      low: Math.min(open, close) - 0.4,
      close,
      volume: 1000 + i,
      symbolId: 'BTCUSDT',
      timeframe: '15m',
      source: 'bybit',
    })
  }
  return candles
}

const FUNDING_POINTS: FundingRatePoint[] = []
for (let i = 0; i < BAR_COUNT; i += 32) {
  FUNDING_POINTS.push({
    timeMs: FIRST_BAR_MS + i * STEP_MS,
    rate: i % 64 === 0 ? 0.0001 : -0.0002,
  })
}

class FixtureCandles {
  private readonly _all: readonly Candle[]

  constructor(all: readonly Candle[]) {
    this._all = all
  }

  async cryptoHistory(): Promise<Result<readonly Candle[], Error>> {
    return ok(this._all)
  }
}

class FixtureFunding {
  private readonly _points: readonly FundingRatePoint[]
  private readonly _fail: boolean

  constructor(points: readonly FundingRatePoint[], fail = false) {
    this._points = points
    this._fail = fail
  }

  async history(
    _symbolId: string,
    sinceMs: number,
    untilMs: number,
  ): Promise<Result<readonly FundingRatePoint[], Error>> {
    if (this._fail) {
      return err(new Error('funding feed unavailable'))
    }
    return ok(this._points.filter((point) => point.timeMs >= sinceMs && point.timeMs <= untilMs))
  }
}

const scripts = new Map<number, { name: string; source: string }>([
  [1, { name: 'Paper Fixture EMA Cross', source: STRATEGY_SOURCE }],
  [2, { name: 'Paper Fixture EMA Cross (editable)', source: STRATEGY_SOURCE }],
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
let service: PaperService

function makeEvaluator(funding: FixtureFunding): PaperEvaluator {
  return new PaperEvaluator(service, new FixtureCandles(fixtureCandles()), funding, {
    tickMs: 30_000,
    warmupBars: 1000,
    maxRunMs: 10_000,
  })
}

async function startInstanceAtFirstBar(userId = 7): Promise<string> {
  const created = await service.create(userId, {
    scriptId: '1',
    symbolId: 'BTCUSDT',
    source: 'bybit',
    timeframe: '15m',
    properties: { initial_capital: 10_000 },
  })
  if (!created.ok) {
    throw new Error(`create failed: ${created.error.detail}`)
  }
  const started = await service.start(userId, created.value.id)
  if (!started.ok) {
    throw new Error(`start failed: ${started.error.detail}`)
  }
  // The fixture starts the instance before the first signal bar: the
  // booking floor is the bar before the series, so every fixture
  // trade is the instance's own (spec §8.1's enumerated setup).
  await db
    .getRepository(PaperInstanceEntity)
    .update({ id: created.value.id }, { startedBarMs: FIRST_BAR_MS - STEP_MS })
  return created.value.id
}

async function driveTo(evaluator: PaperEvaluator, endBarIndex: number): Promise<void> {
  for (let i = 0; i <= endBarIndex; i += 3) {
    await evaluator.evaluateOnce(FIRST_BAR_MS + (i + 1) * STEP_MS)
  }
  await evaluator.evaluateOnce(FIRST_BAR_MS + (endBarIndex + 1) * STEP_MS)
}

function testerRun(): ReturnType<typeof runPineScript> {
  return runPineScript({
    protocolVersion: PINE_PROTOCOL_VERSION,
    source: STRATEGY_SOURCE,
    symbol: 'BTCUSDT',
    timeframe: toPineTimeframe('15m') as string,
    candles: fixtureCandles().map((candle) => ({
      time: candle.timeMs,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
      volume: candle.volume,
    })),
    inputs: {},
    properties: { initial_capital: 10_000 },
  })
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'dachart-paper-test-'))
  db = createPaperDatabase(`file:${join(dir, 'paper.db')}`)
  await migratePaperDatabase(db)
  service = new PaperService(db, scriptSource, {
    maxRunningPerUser: 5,
    maxInstancesPerUser: 25,
    maxRunningGlobal: 200,
    warmupBars: 1000,
  })
})

afterAll(async () => {
  await db.destroy()
  rmSync(dir, { recursive: true, force: true })
})

describe('paper engine vs the tester (spec §8.1)', () => {
  it("books exactly the tester's trades and equity, bar by bar", async () => {
    const evaluator = makeEvaluator(new FixtureFunding([]))
    const instanceId = await startInstanceAtFirstBar()
    await driveTo(evaluator, BAR_COUNT - 1)

    const tester = testerRun()
    expect(tester.trades.length).toBeGreaterThan(2)
    const detail = await service.detail(7, instanceId)
    if (!detail.ok) {
      throw new Error('detail failed')
    }
    expect(detail.value.trades.length).toBe(tester.trades.length)
    for (const [index, trade] of detail.value.trades.entries()) {
      const expected = tester.trades[index] as (typeof tester.trades)[number]
      expect(trade.entryTimeMs).toBe(expected.entryTimeMs)
      expect(trade.exitTimeMs).toBe(expected.exitTimeMs)
      expect(trade.entryPrice).toBeCloseTo(expected.entryPrice, 8)
      expect(trade.exitPrice).toBeCloseTo(expected.exitPrice, 8)
      expect(trade.qty).toBeCloseTo(expected.qty, 8)
      expect(trade.pnl).toBeCloseTo(expected.pnl, 6)
      expect(trade.direction).toBe(expected.direction)
    }
    // Cash is the ledger's equity when flat and its realised part
    // otherwise: capital plus every booked trade's P&L, to the cent.
    const tradeSum = tester.trades.reduce((sum, trade) => sum + trade.pnl, 0)
    expect(detail.value.instance.cash).toBeCloseTo(10_000 + tradeSum, 6)
    const curve = detail.value.instance.equityCurve
    expect(curve.length).toBeGreaterThan(0)
    const lastPoint = curve[curve.length - 1] as (typeof curve)[number]
    expect(lastPoint.equity).toBeCloseTo(detail.value.instance.equity, 8)
  }, 180_000)

  it('is idempotent: a re-delivered evaluation books nothing twice (spec §8.3)', async () => {
    const evaluator = makeEvaluator(new FixtureFunding([]))
    const instanceId = await startInstanceAtFirstBar()
    await driveTo(evaluator, BAR_COUNT - 1)
    const before = await service.detail(7, instanceId)
    if (!before.ok) {
      throw new Error('detail failed')
    }
    // Rewind the watermark and re-deliver the same bars.
    await db
      .getRepository(PaperInstanceEntity)
      .update({ id: instanceId }, { lastEvaluatedBarMs: FIRST_BAR_MS + 100 * STEP_MS })
    await evaluator.evaluateOnce(FIRST_BAR_MS + BAR_COUNT * STEP_MS)
    const after = await service.detail(7, instanceId)
    if (!after.ok) {
      throw new Error('detail failed')
    }
    expect(after.value.trades.length).toBe(before.value.trades.length)
    expect(after.value.instance.cash).toBeCloseTo(before.value.instance.cash, 8)
    expect(after.value.funding.length).toBe(before.value.funding.length)
  }, 180_000)

  it('produces no intent from a forming bar (spec §8.4)', async () => {
    const evaluator = makeEvaluator(new FixtureFunding([]))
    const instanceId = await startInstanceAtFirstBar()
    const tester = testerRun()
    const firstTrade = tester.trades[0] as (typeof tester.trades)[number]
    const entryBarIndex = (firstTrade.entryTimeMs - FIRST_BAR_MS) / STEP_MS
    // Drive until just before the entry bar closes: the signal bar
    // has closed, but the fill bar has not, so nothing may be booked.
    await evaluator.evaluateOnce(firstTrade.entryTimeMs + STEP_MS - 1)
    const beforeClose = await service.detail(7, instanceId)
    if (!beforeClose.ok) {
      throw new Error('detail failed')
    }
    expect(beforeClose.value.trades.length).toBe(0)
    expect(beforeClose.value.instance.position).toBeNull()
    void entryBarIndex
    // The entry bar closes: the position appears, filled at its open.
    await evaluator.evaluateOnce(firstTrade.entryTimeMs + STEP_MS)
    const afterClose = await service.detail(7, instanceId)
    if (!afterClose.ok) {
      throw new Error('detail failed')
    }
    const position =
      afterClose.value.instance.position ?? afterClose.value.instance.strategyPosition
    expect(position).not.toBeNull()
    expect(position?.entryTimeMs).toBe(firstTrade.entryTimeMs)
  }, 180_000)
})

describe('wind-down stop (spec §12.2)', () => {
  it('trades the open position to its end, books no new entries, and accrues funding until the exit', async () => {
    const evaluator = makeEvaluator(new FixtureFunding(FUNDING_POINTS))
    const instanceId = await startInstanceAtFirstBar()
    const tester = testerRun()
    const firstTrade = tester.trades[0] as (typeof tester.trades)[number]
    // Drive until the first position is booked open.
    await evaluator.evaluateOnce(firstTrade.entryTimeMs + STEP_MS)
    const atStop = await service.detail(7, instanceId)
    if (!atStop.ok) {
      throw new Error('detail failed')
    }
    expect(atStop.value.instance.position?.entryTimeMs).toBe(firstTrade.entryTimeMs)
    expect(atStop.value.funding.length).toBe(0)

    const stopping = await service.stop(7, instanceId)
    if (!stopping.ok) {
      throw new Error('stop failed')
    }
    expect(stopping.value.status).toBe('stopping')
    expect(stopping.value.position).not.toBeNull()

    await driveTo(evaluator, BAR_COUNT - 1)
    const detail = await service.detail(7, instanceId)
    if (!detail.ok) {
      throw new Error('detail failed')
    }
    // Terminally stopped, flat, with the wind-down in the log.
    expect(detail.value.instance.status).toBe('stopped')
    expect(detail.value.instance.stoppedAt).not.toBeNull()
    expect(detail.value.instance.position).toBeNull()
    expect(detail.value.events.some((event) => event.type === 'stopping')).toBe(true)
    expect(detail.value.events.some((event) => event.type === 'stopped')).toBe(true)
    // Exactly one booked trade: the position that was open at the
    // stop, closed by the strategy's own exit at the engine's price.
    expect(detail.value.trades.length).toBe(1)
    const booked = detail.value.trades[0] as (typeof detail.value.trades)[number]
    expect(booked.entryTimeMs).toBe(firstTrade.entryTimeMs)
    expect(booked.exitTimeMs).toBe(firstTrade.exitTimeMs)
    expect(booked.exitPrice).toBeCloseTo(firstTrade.exitPrice, 8)
    expect(booked.pnl).toBeCloseTo(firstTrade.pnl, 6)
    // Funding accrued while the position wound down (none existed at
    // the stop) and stopped at the exit bar.
    expect(detail.value.funding.length).toBeGreaterThan(0)
    for (const line of detail.value.funding) {
      expect(line.settledAtMs).toBeGreaterThan(firstTrade.entryTimeMs)
      expect(line.settledAtMs).toBeLessThanOrEqual(firstTrade.exitTimeMs)
    }
    expect(booked.fundingTotal).not.toBeNull()
    // The ledger identity holds to the cent: capital + trade + funding.
    const fundingSum = detail.value.funding.reduce((sum, line) => sum + (line.amount ?? 0), 0)
    expect(detail.value.instance.cash).toBeCloseTo(10_000 + booked.pnl + fundingSum, 6)
    expect(detail.value.instance.equity).toBeCloseTo(detail.value.instance.cash, 6)
    // The export carries the wound-down trade.
    const exported = await service.exportCsv(7, instanceId)
    if (!exported.ok) {
      throw new Error('export failed')
    }
    expect(exported.value.content).toContain('DaChart Paper Trading export')
    const tradeRows = exported.value.content
      .split('\n')
      .filter((line) => line.includes(booked.entryPrice.toFixed(2)))
    expect(tradeRows.length).toBe(1)
  }, 180_000)

  it('survives a service restart mid-series with the uninterrupted result (spec §8.2)', async () => {
    const evaluator = makeEvaluator(new FixtureFunding([]))
    const instanceId = await startInstanceAtFirstBar(8)
    await driveTo(evaluator, 120)
    // A restart is a new service and evaluator over the same
    // database; nothing else carries over.
    const restarted = new PaperService(db, scriptSource, {
      maxRunningPerUser: 5,
      maxInstancesPerUser: 25,
      maxRunningGlobal: 200,
      warmupBars: 1000,
    })
    const evaluator2 = new PaperEvaluator(
      restarted,
      new FixtureCandles(fixtureCandles()),
      new FixtureFunding([]),
      {
        tickMs: 30_000,
        warmupBars: 1000,
        maxRunMs: 10_000,
      },
    )
    await driveTo(evaluator2, BAR_COUNT - 1)
    const tester = testerRun()
    const detail = await restarted.detail(8, instanceId)
    if (!detail.ok) {
      throw new Error('detail failed')
    }
    expect(detail.value.trades.length).toBe(tester.trades.length)
    const tradeSum = tester.trades.reduce((sum, trade) => sum + trade.pnl, 0)
    expect(detail.value.instance.cash).toBeCloseTo(10_000 + tradeSum, 6)
  }, 180_000)

  it('keeps trading its snapshot when the saved script is edited and deleted (spec §7.1)', async () => {
    const evaluator = makeEvaluator(new FixtureFunding([]))
    const created = await service.create(9, {
      scriptId: '2',
      symbolId: 'BTCUSDT',
      source: 'bybit',
      timeframe: '15m',
      properties: { initial_capital: 10_000 },
    })
    if (!created.ok) {
      throw new Error('create failed')
    }
    const instanceId = created.value.id
    expect((await service.start(9, instanceId)).ok).toBe(true)
    await db
      .getRepository(PaperInstanceEntity)
      .update({ id: instanceId }, { startedBarMs: FIRST_BAR_MS - STEP_MS })
    // The saved script is replaced by something else entirely, then
    // deleted: the instance's snapshot must be unaffected either way.
    scripts.set(2, {
      name: 'Something Else',
      source: '//@version=5\nindicator("Nope")\nplot(close)',
    })
    await driveTo(evaluator, 120)
    scripts.delete(2)
    await driveTo(evaluator, BAR_COUNT - 1)
    const tester = testerRun()
    const detail = await service.detail(9, instanceId)
    if (!detail.ok) {
      throw new Error('detail failed')
    }
    expect(detail.value.instance.name).toBe('Paper Fixture EMA Cross (editable)')
    expect(detail.value.trades.length).toBe(tester.trades.length)
  }, 180_000)
})

describe('next-close scheduling', () => {
  it('wakes just past the soonest close among the active timeframes', () => {
    const now = FIRST_BAR_MS + 5 * 60_000
    // 10 minutes remain in the current 15m bar; the buffer rides on top.
    expect(nextCloseDelayMs(['15m'], now, 3_600_000)).toBe(10 * 60_000 + 2_000)
    // A daily group alone does not shorten the 15m wake-up, and the
    // fallback caps everything.
    expect(nextCloseDelayMs(['15m', '1d'], now, 30_000)).toBe(30_000)
    expect(nextCloseDelayMs([], now, 30_000)).toBe(30_000)
    expect(nextCloseDelayMs(['bogus'], now, 30_000)).toBe(30_000)
  })
})

describe('funding (spec §8.1(ii) and §8.5)', () => {
  it('books per-settlement lines whose per-trade totals match the tester report', async () => {
    const evaluator = makeEvaluator(new FixtureFunding(FUNDING_POINTS))
    const instanceId = await startInstanceAtFirstBar()
    await driveTo(evaluator, BAR_COUNT - 1)
    const detail = await service.detail(7, instanceId)
    if (!detail.ok) {
      throw new Error('detail failed')
    }
    expect(detail.value.funding.length).toBeGreaterThan(0)
    const tester = testerRun()
    const report = computeFundingReport(
      tester.trades.map((trade) => ({
        direction: trade.direction,
        qty: trade.qty,
        entryTimeMs: trade.entryTimeMs,
        exitTimeMs: trade.exitTimeMs,
      })),
      FUNDING_POINTS,
      fixtureCandles().map((candle) => ({ time: candle.timeMs, close: candle.close })),
      { sinceMs: FIRST_BAR_MS, untilMs: FIRST_BAR_MS + BAR_COUNT * STEP_MS },
    )
    for (const [index, trade] of detail.value.trades.entries()) {
      const expected = report.perTrade[index]
      if (expected === null || expected === undefined) {
        continue
      }
      expect(trade.fundingTotal).not.toBeNull()
      expect(trade.fundingTotal as number).toBeCloseTo(expected, 6)
    }
    expect(detail.value.instance.fundingIncomplete).toBe(false)
  }, 180_000)

  it('flags an uncovered funding window instead of zero-filling it (spec §8.5)', async () => {
    const evaluator = makeEvaluator(new FixtureFunding([], true))
    const instanceId = await startInstanceAtFirstBar()
    await driveTo(evaluator, BAR_COUNT - 1)
    const detail = await service.detail(7, instanceId)
    if (!detail.ok) {
      throw new Error('detail failed')
    }
    expect(detail.value.trades.length).toBeGreaterThan(0)
    expect(detail.value.instance.fundingIncomplete).toBe(true)
    expect(detail.value.instance.fundingTotal).toBeNull()
    expect(detail.value.funding.length).toBe(0)
    expect(detail.value.events.some((event) => event.type === 'funding-uncovered')).toBe(true)
    const tradeSum = detail.value.trades.reduce((sum, trade) => sum + trade.pnl, 0)
    expect(detail.value.instance.cash).toBeCloseTo(10_000 + tradeSum, 6)
  }, 180_000)
})
