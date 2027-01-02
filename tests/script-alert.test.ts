import { err, ok, type Result } from 'super-result'
import { beforeAll, describe, expect, it } from 'vitest'

import type { Candle } from '../packages/shared/src/candle.interface.js'
import { MAX_ACTIVE_SCRIPT_ALERTS } from '../packages/shared/src/alert.js'
import { ScriptAlertEvaluator } from '../apps/server/src/data/script-alert-evaluator.js'
import { ScriptAlertRunner } from '../apps/server/src/data/script-alert-runner.js'
import { createDatabase, epochSecondsNow, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { UserEntity } from '../apps/server/src/db/user-entity.js'
import { ScriptAlertService } from '../apps/server/src/workspace/script-alert-service.js'
import { ScriptService } from '../apps/server/src/workspace/script-service.js'
import { type ScriptRecord } from '../apps/server/src/workspace/script-record.interface.js'
import { type PageRequest } from '../apps/server/src/workspace/page-request.interface.js'

const HOUR_MS = 3_600_000
const FIRST_PAGE: PageRequest = { cursor: undefined, limit: 50 }

const SIGNAL_SCRIPT = `//@version=5
indicator("Signal", overlay=true)
alertcondition(close > 100, title="Above 100", message="closed above 100")
alertcondition(close < 90, title="Below 90", message="closed below 90")
plot(close)
`

const PLAIN_SCRIPT = `//@version=5
indicator("Plain", overlay=true)
plot(close)
`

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

class StubCandleSource {
  private _series: readonly Candle[] | undefined

  set(candles: readonly Candle[]): void {
    this._series = candles
  }

  cryptoHistory(): Promise<Result<readonly Candle[], Error>> {
    return Promise.resolve(this._series ? ok(this._series) : err(new Error('no series stubbed')))
  }
}

describe('ScriptAlertService and ScriptAlertEvaluator', () => {
  let db: Database
  let scripts: ScriptService
  let alerts: ScriptAlertService
  let source: StubCandleSource
  let evaluator: ScriptAlertEvaluator
  let userId = 0
  let otherUserId = 0
  let signalScript: ScriptRecord
  let plainScript: ScriptRecord
  let evalScript: ScriptRecord

  beforeAll(async () => {
    db = createDatabase(':memory:')
    await migrateDatabase(db)
    scripts = new ScriptService(db)
    source = new StubCandleSource()
    source.set([candle(0, 95), candle(HOUR_MS, 105)])
    const runner = new ScriptAlertRunner()
    alerts = new ScriptAlertService(db, scripts, runner, source)
    evaluator = new ScriptAlertEvaluator(alerts, runner, source)
    const now = epochSecondsNow()
    const users = db.getRepository(UserEntity)
    const inserted = await users.save([
      users.create({
        email: 'script-alerts@example.com',
        passwordHash: 'x',
        createdAt: now,
        updatedAt: now,
      }),
      users.create({
        email: 'script-alerts-other@example.com',
        passwordHash: 'x',
        createdAt: now,
        updatedAt: now,
      }),
    ])
    userId = inserted[0]?.id ?? 0
    otherUserId = inserted[1]?.id ?? 0
    const signal = await scripts.create(userId, 'Signal', SIGNAL_SCRIPT)
    const plain = await scripts.create(userId, 'Plain', PLAIN_SCRIPT)
    const evalOwned = await scripts.create(otherUserId, 'Eval Signal', SIGNAL_SCRIPT)
    if (!signal.ok || !plain.ok || !evalOwned.ok) {
      throw new Error('script setup failed')
    }
    signalScript = signal.value
    plainScript = plain.value
    evalScript = evalOwned.value
  })

  it('enumerates the alertconditions a script declares', async () => {
    const conditions = await alerts.enumerateConditions(userId, signalScript.id, 'BTCUSDT', '1h')
    expect(conditions.ok).toBe(true)
    if (!conditions.ok) {
      return
    }
    expect(conditions.value.map((condition) => condition.title)).toEqual(['Above 100', 'Below 90'])
  })

  it('rejects a script that declares no alertcondition', async () => {
    const created = await alerts.create(userId, {
      scriptId: plainScript.id,
      symbolId: 'BTCUSDT',
      timeframe: '1h',
      conditionTitle: 'Anything',
    })
    expect(created.ok).toBe(false)
    if (created.ok) {
      return
    }
    expect(created.error.status).toBe(400)
    expect(created.error.title).toBe('No Alert Conditions')
  })

  it('rejects a condition title the script does not declare', async () => {
    const created = await alerts.create(userId, {
      scriptId: signalScript.id,
      symbolId: 'BTCUSDT',
      timeframe: '1h',
      conditionTitle: 'Not Declared',
    })
    expect(created.ok).toBe(false)
    if (created.ok) {
      return
    }
    expect(created.error.status).toBe(400)
    expect(created.error.title).toBe('Unknown Alert Condition')
  })

  it('does not let another user alert on a script they do not own', async () => {
    const created = await alerts.create(otherUserId, {
      scriptId: signalScript.id,
      symbolId: 'BTCUSDT',
      timeframe: '1h',
      conditionTitle: 'Above 100',
    })
    expect(created.ok).toBe(false)
    if (created.ok) {
      return
    }
    expect(created.error.status).toBe(404)
  })

  // Filling the cap costs one real script run per create (condition
  // enumeration), so this test needs far more than the default timeout.
  it('caps active script alerts at the limit and frees the slot on pause', async () => {
    const createdIds: number[] = []
    for (let index = 0; index < MAX_ACTIVE_SCRIPT_ALERTS; index += 1) {
      const created = await alerts.create(userId, {
        scriptId: signalScript.id,
        symbolId: `CAP${index}USDT`,
        timeframe: '1h',
        conditionTitle: 'Above 100',
      })
      expect(created.ok).toBe(true)
      if (created.ok) {
        createdIds.push(created.value.id)
      }
    }
    const overflow = await alerts.create(userId, {
      scriptId: signalScript.id,
      symbolId: 'OVERFLOWUSDT',
      timeframe: '1h',
      conditionTitle: 'Above 100',
    })
    expect(overflow.ok).toBe(false)
    if (!overflow.ok) {
      expect(overflow.error.status).toBe(409)
      expect(overflow.error.title).toBe('Script Alert Limit Reached')
    }

    const firstId = createdIds[0]
    if (firstId === undefined) {
      throw new Error('cap setup failed')
    }
    const paused = await alerts.setActive(userId, firstId, false)
    expect(paused.ok).toBe(true)

    const replacement = await alerts.create(userId, {
      scriptId: signalScript.id,
      symbolId: 'FFFUSDT',
      timeframe: '1h',
      conditionTitle: 'Above 100',
    })
    expect(replacement.ok).toBe(true)

    const resumed = await alerts.setActive(userId, firstId, true)
    expect(resumed.ok).toBe(false)
    if (!resumed.ok) {
      expect(resumed.error.title).toBe('Script Alert Limit Reached')
    }

    // Leave the shared user under the cap for the evaluator tests.
    if (replacement.ok) {
      await alerts.remove(userId, replacement.value.id)
    }
    for (const id of createdIds.slice(1)) {
      await alerts.remove(userId, id)
    }
  }, 120_000)

  it('fires when the chosen condition fires on the latest closed bar, and stays active', async () => {
    const created = await alerts.create(otherUserId, {
      scriptId: evalScript.id,
      symbolId: 'BTCUSDT',
      timeframe: '1h',
      conditionTitle: 'Above 100',
    })
    expect(created.ok).toBe(true)
    if (!created.ok) {
      return
    }
    source.set([candle(0, 95), candle(HOUR_MS, 105), candle(2 * HOUR_MS, 130)])
    await evaluator.evaluateOnce(2 * HOUR_MS + 30 * 60_000)

    const triggers = await alerts.listTriggers(otherUserId, created.value.id, FIRST_PAGE)
    expect(triggers.ok).toBe(true)
    if (!triggers.ok) {
      return
    }
    expect(triggers.value.items).toHaveLength(1)
    expect(triggers.value.items[0]?.price).toBe(105)
    expect(triggers.value.items[0]?.barTimeMs).toBe(HOUR_MS)
    expect(triggers.value.items[0]?.title).toBe('Above 100')
    const listed = await alerts.list(otherUserId, FIRST_PAGE)
    const record = listed.items.find((entry) => entry.id === created.value.id)
    expect(record?.active).toBe(true)
    expect(record?.lastEvaluatedBarMs).toBe(HOUR_MS)
  })

  it('does not fire again on a second pass over the same bar', async () => {
    const listed = await alerts.list(otherUserId, FIRST_PAGE)
    const alert = listed.items[0]
    if (!alert) {
      throw new Error('evaluator setup missing')
    }
    await evaluator.evaluateOnce(2 * HOUR_MS + 45 * 60_000)
    const triggers = await alerts.listTriggers(otherUserId, alert.id, FIRST_PAGE)
    expect(triggers.ok).toBe(true)
    if (!triggers.ok) {
      return
    }
    expect(triggers.value.items).toHaveLength(1)
  })

  it('does not fire when the signal sits mid-history but not on the latest closed bar', async () => {
    const listed = await alerts.list(otherUserId, FIRST_PAGE)
    const alert = listed.items[0]
    if (!alert) {
      throw new Error('evaluator setup missing')
    }
    source.set([candle(0, 95), candle(HOUR_MS, 105), candle(2 * HOUR_MS, 95)])
    await evaluator.evaluateOnce(3 * HOUR_MS + 30 * 60_000)
    const triggers = await alerts.listTriggers(otherUserId, alert.id, FIRST_PAGE)
    expect(triggers.ok).toBe(true)
    if (!triggers.ok) {
      return
    }
    expect(triggers.value.items).toHaveLength(1)
    const after = await alerts.list(otherUserId, FIRST_PAGE)
    expect(after.items[0]?.lastEvaluatedBarMs).toBe(2 * HOUR_MS)
  })

  it('fires again on a later bar: script alerts are recurring', async () => {
    const listed = await alerts.list(otherUserId, FIRST_PAGE)
    const alert = listed.items[0]
    if (!alert) {
      throw new Error('evaluator setup missing')
    }
    source.set([
      candle(0, 95),
      candle(HOUR_MS, 105),
      candle(2 * HOUR_MS, 95),
      candle(3 * HOUR_MS, 115),
    ])
    await evaluator.evaluateOnce(4 * HOUR_MS + 30 * 60_000)
    const triggers = await alerts.listTriggers(otherUserId, alert.id, FIRST_PAGE)
    expect(triggers.ok).toBe(true)
    if (!triggers.ok) {
      return
    }
    expect(triggers.value.items).toHaveLength(2)
    expect(triggers.value.items[1]?.price).toBe(115)
    expect(triggers.value.items[1]?.barTimeMs).toBe(3 * HOUR_MS)
  })

  it('ignores a signal that only the forming bar makes', async () => {
    const created = await scripts.create(otherUserId, 'Forming Signal', SIGNAL_SCRIPT)
    expect(created.ok).toBe(true)
    if (!created.ok) {
      return
    }
    const alert = await alerts.create(otherUserId, {
      scriptId: created.value.id,
      symbolId: 'ETHUSDT',
      timeframe: '1h',
      conditionTitle: 'Above 100',
    })
    expect(alert.ok).toBe(true)
    if (!alert.ok) {
      return
    }
    source.set([candle(0, 95), candle(HOUR_MS, 95), candle(2 * HOUR_MS, 150)])
    await evaluator.evaluateOnce(2 * HOUR_MS + 30 * 60_000)
    const triggers = await alerts.listTriggers(otherUserId, alert.value.id, FIRST_PAGE)
    expect(triggers.ok).toBe(true)
    if (!triggers.ok) {
      return
    }
    expect(triggers.value.items).toHaveLength(0)

    await evaluator.evaluateOnce(3 * HOUR_MS + 30 * 60_000)
    const later = await alerts.listTriggers(otherUserId, alert.value.id, FIRST_PAGE)
    expect(later.ok).toBe(true)
    if (!later.ok) {
      return
    }
    expect(later.value.items).toHaveLength(1)
    expect(later.value.items[0]?.price).toBe(150)
  })

  it('keeps evaluating other alerts when one script breaks after creation', async () => {
    const broken = await scripts.create(otherUserId, 'Breakable', SIGNAL_SCRIPT)
    expect(broken.ok).toBe(true)
    if (!broken.ok) {
      return
    }
    const brokenAlert = await alerts.create(otherUserId, {
      scriptId: broken.value.id,
      symbolId: 'SOLUSDT',
      timeframe: '1h',
      conditionTitle: 'Above 100',
    })
    expect(brokenAlert.ok).toBe(true)
    if (!brokenAlert.ok) {
      return
    }
    const updated = await scripts.update(
      otherUserId,
      broken.value.id,
      'Breakable',
      'this is not pine at all {{{',
    )
    expect(updated.ok).toBe(true)

    const listed = await alerts.list(otherUserId, FIRST_PAGE)
    const healthy = listed.items[0]
    if (!healthy) {
      throw new Error('evaluator setup missing')
    }
    source.set([
      candle(0, 95),
      candle(HOUR_MS, 105),
      candle(2 * HOUR_MS, 95),
      candle(3 * HOUR_MS, 115),
      candle(4 * HOUR_MS, 125),
    ])
    await evaluator.evaluateOnce(5 * HOUR_MS + 30 * 60_000)

    const healthyTriggers = await alerts.listTriggers(otherUserId, healthy.id, FIRST_PAGE)
    expect(healthyTriggers.ok).toBe(true)
    if (!healthyTriggers.ok) {
      return
    }
    expect(healthyTriggers.value.items).toHaveLength(3)
    const brokenTriggers = await alerts.listTriggers(otherUserId, brokenAlert.value.id, FIRST_PAGE)
    expect(brokenTriggers.ok).toBe(true)
    if (!brokenTriggers.ok) {
      return
    }
    expect(brokenTriggers.value.items).toHaveLength(0)
    const after = await alerts.list(otherUserId, FIRST_PAGE)
    const brokenRecord = after.items.find((entry) => entry.id === brokenAlert.value.id)
    expect(brokenRecord?.lastEvaluatedBarMs).toBe(4 * HOUR_MS)
    expect(brokenRecord?.active).toBe(true)
  })
})
