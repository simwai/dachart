import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { err, ok, type Result } from 'super-result'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { FundingRatePoint } from '../packages/shared/src/api-types.js'
import type { Candle } from '../packages/shared/src/candle.interface.js'
import { HttpProblem } from '../apps/server/src/http/http-problem.js'
import { PaperEvaluator } from '../apps/server/src/paper/paper-evaluator.js'
import type { PaperEvaluatorConfig } from '../apps/server/src/paper/paper-evaluator-config.interface.js'
import { PaperInstanceEntity } from '../apps/server/src/paper/paper-instance-entity.js'
import { PaperOrderEntity } from '../apps/server/src/paper/paper-order-entity.js'
import { createPaperDatabase, migratePaperDatabase } from '../apps/server/src/paper/paper-db.js'
import { type PaperDatabase } from '../apps/server/src/paper/paper-database.type.js'
import { PaperService } from '../apps/server/src/paper/paper-service.js'
import type { PaperRiskRules } from '../apps/server/src/paper/risk-rules.interface.js'

/**
 * Evaluator-level proofs for the two behaviours this train adds
 * over the milestone-2 booking path: close-cross exits (a wick
 * through the exit level is not an exit; the close is) and the
 * per-book risk gate (a rejected intent books nothing and leaves an
 * intent-rejected event), plus the order journal the execution
 * engine writes for every fill. The harness mirrors
 * paper-engine.test.ts exactly; each describe gets its own database
 * so an evaluator never sees another describe's instances.
 */

const STEP_MS = 900_000 // 15m
const FIRST_BAR_MS = 1_700_000_100_000

const CLOSE_CROSS_STRATEGY = `//@version=5
strategy("Close-Cross Fixture", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=100, pyramiding=0)
if bar_index == 0
    strategy.entry("Long", strategy.long)
if strategy.position_size > 0 and close < 98
    strategy.close("Long", comment="close-cross exit")
plot(close)
`

const SAWTOOTH_STRATEGY = `//@version=5
strategy("Sawtooth Longs", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=100, pyramiding=0)
if ta.crossover(close, 95)
    strategy.entry("L", strategy.long)
if ta.crossunder(close, 95)
    strategy.close("L")
plot(close)
`

function candle(index: number, open: number, close: number, low: number): Candle {
  return {
    timeMs: FIRST_BAR_MS + index * STEP_MS,
    open,
    high: Math.max(open, close) + 0.4,
    low,
    close,
    volume: 1000,
    symbolId: 'BTCUSDT',
    timeframe: '15m',
    source: 'bybit',
  }
}

/** Wick bars dip to 90 (through the 98 exit level) but close at 99;
 * only bar 5 CLOSES below 98, so the exit fills at bar 6's open. */
function closeCrossCandles(): Candle[] {
  const closes = [100, 100, 99, 99, 99, 94, 94]
  const lows = [99.6, 99.6, 90, 90, 90, 93.6, 93.6]
  return closes.map((close, index) =>
    candle(
      index,
      index === 0 ? close : (closes[index - 1] as number),
      close,
      lows[index] as number,
    ),
  )
}

/** Alternating 92/96 closes: every long buys the 96 open and sells
 * the 92 open — a loss each time, six trades over 24 bars. */
function sawtoothCandles(): Candle[] {
  const candles: Candle[] = []
  for (let index = 0; index < 24; index += 1) {
    const close = index % 2 === 0 ? 92 : 96
    candles.push(
      candle(index, index === 0 ? close : (candles[index - 1] as Candle).close, close, close - 0.4),
    )
  }
  return candles
}

class FixtureCandles {
  constructor(private readonly _all: readonly Candle[]) {}

  async cryptoHistory(): Promise<Result<readonly Candle[], Error>> {
    return ok(this._all)
  }
}

class FixtureFunding {
  async history(): Promise<Result<readonly FundingRatePoint[], Error>> {
    return ok([])
  }
}

const scripts = new Map<number, { name: string; source: string }>([
  [1, { name: 'Close-Cross Fixture', source: CLOSE_CROSS_STRATEGY }],
  [2, { name: 'Sawtooth Longs', source: SAWTOOTH_STRATEGY }],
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

interface Harness {
  dir: string
  db: PaperDatabase
  service: PaperService
  evaluator: PaperEvaluator
  instanceId: string
}

async function makeHarness(
  scriptId: string,
  candles: readonly Candle[],
  config?: Partial<PaperEvaluatorConfig>,
): Promise<Harness> {
  const dir = mkdtempSync(join(tmpdir(), 'dachart-paper-gate-'))
  const db = createPaperDatabase(`file:${join(dir, 'paper.db')}`)
  await migratePaperDatabase(db)
  const service = new PaperService(db, scriptSource, {
    maxRunningPerUser: 5,
    maxInstancesPerUser: 25,
    maxRunningGlobal: 200,
    warmupBars: 1000,
  })
  const created = await service.create(7, {
    scriptId,
    symbolId: 'BTCUSDT',
    source: 'bybit',
    timeframe: '15m',
    properties: { initial_capital: 10_000 },
  })
  if (!created.ok) {
    throw new Error(`create failed: ${created.error.detail}`)
  }
  const started = await service.start(7, created.value.id)
  if (!started.ok) {
    throw new Error(`start failed: ${started.error.detail}`)
  }
  await db
    .getRepository(PaperInstanceEntity)
    .update({ id: created.value.id }, { startedBarMs: FIRST_BAR_MS - STEP_MS })
  const evaluator = new PaperEvaluator(service, new FixtureCandles(candles), new FixtureFunding(), {
    tickMs: 30_000,
    warmupBars: 1000,
    maxRunMs: 10_000,
    ...config,
  })
  return { dir, db, service, evaluator, instanceId: created.value.id }
}

async function tearDown(harness: Harness): Promise<void> {
  await harness.db.destroy()
  rmSync(harness.dir, { recursive: true, force: true })
}

describe('close-cross exits — the wick does not exit, the close does', () => {
  let harness: Harness

  beforeAll(async () => {
    harness = await makeHarness('1', closeCrossCandles())
  }, 120_000)

  afterAll(async () => {
    await tearDown(harness)
  })

  it('holds the position through wick bars that cross the exit level intrabar', async () => {
    // Bars 0..5 are closed. The exit condition (close < 98) first
    // holds on bar 5, but its fill is bar 6's open — not yet in the
    // series — so the position must still be open, with no trade.
    await harness.evaluator.evaluateOnce(FIRST_BAR_MS + 6 * STEP_MS)
    const detail = await harness.service.detail(7, harness.instanceId)
    if (!detail.ok) {
      throw new Error('detail failed')
    }
    expect(detail.value.trades).toHaveLength(0)
    expect(detail.value.instance.position).not.toBeNull()
    expect(detail.value.instance.position?.avgPrice).toBe(100)
  })

  it('books the exit at the next bar open once the closing bar is in', async () => {
    await harness.evaluator.evaluateOnce(FIRST_BAR_MS + 7 * STEP_MS)
    const detail = await harness.service.detail(7, harness.instanceId)
    if (!detail.ok) {
      throw new Error('detail failed')
    }
    expect(detail.value.trades).toHaveLength(1)
    const trade = detail.value.trades[0]
    expect(trade?.exitTimeMs).toBe(FIRST_BAR_MS + 6 * STEP_MS)
    expect(trade?.exitPrice).toBe(94)
    expect(detail.value.instance.position).toBeNull()
  })

  it('journals a filled order with the full state history for the trade', async () => {
    const orders = await harness.db
      .getRepository(PaperOrderEntity)
      .find({ where: { instanceId: harness.instanceId } })
    expect(orders.length).toBeGreaterThanOrEqual(2)
    for (const order of orders) {
      expect(order.state).toBe('filled')
      const history = JSON.parse(order.historyJson) as Array<{ state: string }>
      expect(history.map((entry) => entry.state)).toEqual([
        'created',
        'submitted',
        'accepted',
        'filled',
      ])
    }
  })
})

describe('risk gate — streak lock pooled per side', () => {
  const LOCK_AFTER_TWO: PaperRiskRules = {
    maxConcurrentPositions: 999,
    antiHedge: false,
    maxNotionalMultipleOfBalance: 1e9,
    streakLockLosses: 2,
    minTargetR: null,
  }
  let gated: Harness
  let control: Harness

  beforeAll(async () => {
    gated = await makeHarness('2', sawtoothCandles(), { riskRulesFor: () => LOCK_AFTER_TWO })
    control = await makeHarness('2', sawtoothCandles())
  }, 120_000)

  afterAll(async () => {
    await tearDown(gated)
    await tearDown(control)
  })

  it('the ungated control books every sawtooth trade, each a loss', async () => {
    await control.evaluator.evaluateOnce(FIRST_BAR_MS + 24 * STEP_MS)
    const detail = await control.service.detail(7, control.instanceId)
    if (!detail.ok) {
      throw new Error('detail failed')
    }
    expect(detail.value.trades.length).toBeGreaterThanOrEqual(4)
    for (const trade of detail.value.trades) {
      expect(trade.pnl).toBeLessThan(0)
    }
  })

  it('the gate books the first two losses, then refuses the side', async () => {
    await gated.evaluator.evaluateOnce(FIRST_BAR_MS + 24 * STEP_MS)
    const detail = await gated.service.detail(7, gated.instanceId)
    if (!detail.ok) {
      throw new Error('detail failed')
    }
    expect(detail.value.trades).toHaveLength(2)
    const rejections = detail.value.events.filter((event) => event.type === 'intent-rejected')
    expect(rejections.length).toBeGreaterThanOrEqual(1)
    expect(rejections[0]?.detail).toMatchObject({ rule: 'streak-lock' })
  })
})

describe('risk gate — notional cap', () => {
  let harness: Harness

  beforeAll(async () => {
    harness = await makeHarness('2', sawtoothCandles(), {
      riskRulesFor: () => ({
        maxConcurrentPositions: 999,
        antiHedge: false,
        maxNotionalMultipleOfBalance: 0.5,
        streakLockLosses: null,
        minTargetR: null,
      }),
    })
  }, 120_000)

  afterAll(async () => {
    await tearDown(harness)
  })

  it('a 100 percent-of-equity entry never passes a 0.5x balance cap', async () => {
    await harness.evaluator.evaluateOnce(FIRST_BAR_MS + 24 * STEP_MS)
    const detail = await harness.service.detail(7, harness.instanceId)
    if (!detail.ok) {
      throw new Error('detail failed')
    }
    expect(detail.value.trades).toHaveLength(0)
    expect(detail.value.instance.position).toBeNull()
    const rejections = detail.value.events.filter((event) => event.type === 'intent-rejected')
    expect(rejections.length).toBeGreaterThanOrEqual(1)
    expect(rejections[0]?.detail).toMatchObject({ rule: 'notional-cap' })
  })
})
