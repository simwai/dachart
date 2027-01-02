import { err, ok, type Result } from 'super-result'
import { beforeAll, describe, expect, it } from 'vitest'

import { crossedLevel, lastClosedPair } from '../packages/shared/src/alert.js'
import type { Candle } from '../packages/shared/src/candle.interface.js'
import { AlertEvaluator } from '../apps/server/src/data/alert-evaluator.js'
import { createDatabase, epochSecondsNow, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { UserEntity } from '../apps/server/src/db/user-entity.js'
import { AlertService } from '../apps/server/src/workspace/alert-service.js'
import { type PageRequest } from '../apps/server/src/workspace/page-request.interface.js'

const HOUR_MS = 3_600_000
const FIRST_PAGE: PageRequest = { cursor: undefined, limit: 50 }

function candle(timeMs: number, close: number): Candle {
  return {
    timeMs,
    open: close,
    high: close + 1,
    low: close - 1,
    close,
    volume: 10,
    symbolId: 'BTCUSDT',
    timeframe: '1h',
    source: 'bybit',
  }
}

describe('crossedLevel', () => {
  it('fires crosses_above when the closes straddle the level upward', () => {
    expect(crossedLevel('crosses_above', 100, 99, 101)).toBe(true)
  })

  it('fires crosses_below when the closes straddle the level downward', () => {
    expect(crossedLevel('crosses_below', 100, 101, 99)).toBe(true)
  })

  it('does not fire when both closes sit on the same side of the level', () => {
    expect(crossedLevel('crosses_above', 100, 101, 102)).toBe(false)
    expect(crossedLevel('crosses_above', 100, 98, 99)).toBe(false)
    expect(crossedLevel('crosses_below', 100, 98, 97)).toBe(false)
    expect(crossedLevel('crosses_below', 100, 102, 101)).toBe(false)
  })

  it('does not fire when the latest close only touches the level', () => {
    expect(crossedLevel('crosses_above', 100, 99, 100)).toBe(false)
    expect(crossedLevel('crosses_below', 100, 101, 100)).toBe(false)
  })

  it('fires when the previous close sat on the level and the latest moves past it', () => {
    expect(crossedLevel('crosses_above', 100, 100, 101)).toBe(true)
    expect(crossedLevel('crosses_below', 100, 100, 99)).toBe(true)
  })

  it('does not fire for the opposite condition on the same move', () => {
    expect(crossedLevel('crosses_below', 100, 99, 101)).toBe(false)
    expect(crossedLevel('crosses_above', 100, 101, 99)).toBe(false)
  })
})

describe('lastClosedPair', () => {
  it('excludes the forming candle even when it is the newest bar', () => {
    const series = [candle(0, 99), candle(HOUR_MS, 101), candle(2 * HOUR_MS, 130)]
    const pair = lastClosedPair(series, HOUR_MS, 2 * HOUR_MS + 30 * 60_000)
    expect(pair?.previous.close).toBe(99)
    expect(pair?.latest.close).toBe(101)
  })

  it('returns undefined with fewer than two closed candles', () => {
    expect(lastClosedPair([], HOUR_MS, 10 * HOUR_MS)).toBeUndefined()
    expect(lastClosedPair([candle(0, 99)], HOUR_MS, 10 * HOUR_MS)).toBeUndefined()
    expect(
      lastClosedPair([candle(0, 99), candle(HOUR_MS, 101)], HOUR_MS, HOUR_MS + 1),
    ).toBeUndefined()
  })

  it('counts a candle as closed exactly at its end time', () => {
    const series = [candle(0, 99), candle(HOUR_MS, 101)]
    const pair = lastClosedPair(series, HOUR_MS, 2 * HOUR_MS)
    expect(pair?.latest.close).toBe(101)
  })
})

class StubCandleSource {
  private readonly _series = new Map<string, readonly Candle[]>()

  set(symbolId: string, candles: readonly Candle[]): void {
    this._series.set(symbolId, candles)
  }

  cryptoHistory(symbolId: string): Promise<Result<readonly Candle[], Error>> {
    const series = this._series.get(symbolId)
    return Promise.resolve(series ? ok(series) : err(new Error('no such series')))
  }
}

describe('AlertEvaluator', () => {
  let db: Database
  let alerts: AlertService
  let userId = 0

  beforeAll(async () => {
    db = createDatabase(':memory:')
    await migrateDatabase(db)
    alerts = new AlertService(db)
    const now = epochSecondsNow()
    const users = db.getRepository(UserEntity)
    const inserted = await users.save(
      users.create({
        email: 'alerts@example.com',
        passwordHash: 'x',
        createdAt: now,
        updatedAt: now,
      }),
    )
    userId = inserted.id
  })

  it('records a trigger on a closed-candle cross and switches the alert off', async () => {
    const created = await alerts.create(userId, {
      symbolId: 'BTCUSDT',
      timeframe: '1h',
      condition: 'crosses_above',
      level: 100,
    })
    expect(created.ok).toBe(true)
    if (!created.ok) {
      return
    }
    const source = new StubCandleSource()
    source.set('BTCUSDT', [candle(0, 99), candle(HOUR_MS, 101), candle(2 * HOUR_MS, 130)])
    const evaluator = new AlertEvaluator(alerts, source)

    await evaluator.evaluateOnce(2 * HOUR_MS + 30 * 60_000)

    const triggers = await alerts.listTriggers(userId, created.value.id, FIRST_PAGE)
    expect(triggers.ok).toBe(true)
    if (!triggers.ok) {
      return
    }
    expect(triggers.value.items).toHaveLength(1)
    expect(triggers.value.items[0]?.price).toBe(101)
    const listed = await alerts.list(userId, FIRST_PAGE)
    const record = listed.items.find((entry) => entry.id === created.value.id)
    expect(record?.active).toBe(false)
    expect(record?.lastTriggeredAt).not.toBeNull()
  })

  it('does not fire again on a later pass over the same candles', async () => {
    const created = await alerts.create(userId, {
      symbolId: 'BTCUSDT',
      timeframe: '1h',
      condition: 'crosses_above',
      level: 100,
    })
    expect(created.ok).toBe(true)
    if (!created.ok) {
      return
    }
    const source = new StubCandleSource()
    source.set('BTCUSDT', [candle(0, 99), candle(HOUR_MS, 101), candle(2 * HOUR_MS, 130)])
    const evaluator = new AlertEvaluator(alerts, source)

    await evaluator.evaluateOnce(2 * HOUR_MS + 30 * 60_000)
    await evaluator.evaluateOnce(2 * HOUR_MS + 45 * 60_000)

    const triggers = await alerts.listTriggers(userId, created.value.id, FIRST_PAGE)
    expect(triggers.ok).toBe(true)
    if (!triggers.ok) {
      return
    }
    expect(triggers.value.items).toHaveLength(1)
  })

  it('ignores a cross that only the forming candle makes', async () => {
    const created = await alerts.create(userId, {
      symbolId: 'ETHUSDT',
      timeframe: '1h',
      condition: 'crosses_above',
      level: 100,
    })
    expect(created.ok).toBe(true)
    if (!created.ok) {
      return
    }
    const source = new StubCandleSource()
    const eth = (timeMs: number, close: number): Candle => ({
      ...candle(timeMs, close),
      symbolId: 'ETHUSDT',
    })
    source.set('ETHUSDT', [eth(0, 99), eth(HOUR_MS, 98), eth(2 * HOUR_MS, 150)])
    const evaluator = new AlertEvaluator(alerts, source)

    await evaluator.evaluateOnce(2 * HOUR_MS + 30 * 60_000)

    const triggers = await alerts.listTriggers(userId, created.value.id, FIRST_PAGE)
    expect(triggers.ok).toBe(true)
    if (!triggers.ok) {
      return
    }
    expect(triggers.value.items).toHaveLength(0)
    const listed = await alerts.list(userId, FIRST_PAGE)
    const record = listed.items.find((entry) => entry.id === created.value.id)
    expect(record?.active).toBe(true)
  })
})
