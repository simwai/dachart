import { err, ok, type Result } from "super-result"
import { In, MoreThan, Not, type FindOptionsWhere, type Repository } from "typeorm"

import {
  MAX_ACTIVE_SCRIPT_ALERTS,
  SCRIPT_ALERT_HISTORY_LIMIT,
  closedSeries,
} from "../../shared/alert.js"
import { timeframeMs } from "../../shared/candle.js"
import { epochSecondsNow, type Database } from "../db/client.js"
import { ScriptAlertEntity } from "../db/script-alert-entity.js"
import { ScriptAlertTriggerEntity } from "../db/script-alert-trigger-entity.js"
import { ScriptEntity } from "../db/script-entity.js"
import type { AlertCandleSource } from "../data/alert-evaluator.js"
import type { ScriptAlertCondition, ScriptAlertRunner } from "../data/script-alert-runner.js"
import { HttpProblem } from "../errors.js"
import { cutPage, type Page, type PageRequest } from "./pagination.js"
import type { ScriptService } from "./script-service.js"

export interface ScriptAlertRecord {
  readonly id: number
  readonly scriptId: number
  readonly scriptName: string
  readonly symbolId: string
  readonly timeframe: string
  readonly conditionTitle: string
  readonly active: boolean
  readonly createdAt: string
  readonly lastTriggeredAt: string | null
  readonly lastEvaluatedBarMs: number | null
}

export interface ActiveScriptAlert extends ScriptAlertRecord {
  readonly source: string
}

export interface ScriptAlertTriggerRecord {
  readonly id: number
  readonly alertId: number
  readonly barTimeMs: number
  readonly title: string
  readonly message: string
  readonly price: number
  readonly triggeredAt: string
}

export interface NewScriptAlert {
  readonly scriptId: number
  readonly symbolId: string
  readonly timeframe: string
  readonly conditionTitle: string
}

export interface ScriptAlertFiring {
  readonly barTimeMs: number
  readonly title: string
  readonly message: string
  readonly price: number
}

function limitProblem(): HttpProblem {
  return new HttpProblem(
    409,
    "Script Alert Limit Reached",
    `At most ${MAX_ACTIVE_SCRIPT_ALERTS} script alerts can be active at once. Pause or delete an active script alert to free a slot.`,
  )
}

function toTriggerRecord(row: ScriptAlertTriggerEntity): ScriptAlertTriggerRecord {
  return {
    id: row.id,
    alertId: row.scriptAlertId,
    barTimeMs: row.barTimeMs,
    title: row.title,
    message: row.message,
    price: row.price,
    triggeredAt: row.triggeredAt,
  }
}

export class ScriptAlertService {
  private readonly _db: Database
  private readonly _scripts: ScriptService
  private readonly _runner: ScriptAlertRunner
  private readonly _candles: AlertCandleSource

  constructor(
    db: Database,
    scripts: ScriptService,
    runner: ScriptAlertRunner,
    candles: AlertCandleSource,
  ) {
    this._db = db
    this._scripts = scripts
    this._runner = runner
    this._candles = candles
  }

  async list(userId: number, page: PageRequest): Promise<Page<ScriptAlertRecord>> {
    const where: FindOptionsWhere<ScriptAlertEntity> = { userId }
    if (page.cursor !== undefined) {
      where.id = MoreThan(page.cursor)
    }
    const rows = await this._alerts().find({
      where,
      order: { id: "ASC" },
      take: page.limit + 1,
    })
    const cut = cutPage(rows, page.limit)
    const names = await this._scriptNames(cut.items.map((row) => row.scriptId))
    return {
      items: cut.items.map((row) => this._toRecord(row, names.get(row.scriptId) ?? "")),
      nextCursor: cut.nextCursor,
    }
  }

  // The declared conditions come from a real run over recent closed
  // candles, not from parsing the source: only the engine knows which
  // alertcondition() calls a script actually reaches.
  async enumerateConditions(
    userId: number,
    scriptId: number,
    symbolId: string,
    timeframe: string,
  ): Promise<Result<readonly ScriptAlertCondition[], HttpProblem>> {
    const script = await this._scripts.getById(userId, scriptId)
    if (!script.ok) {
      return script
    }
    const step = timeframeMs(timeframe)
    if (step === undefined) {
      return err(new HttpProblem(400, "Invalid Timeframe", `Unknown timeframe ${timeframe}.`))
    }
    const history = await this._candles.cryptoHistory(
      symbolId,
      timeframe,
      SCRIPT_ALERT_HISTORY_LIMIT,
    )
    if (!history.ok) {
      return err(
        new HttpProblem(
          502,
          "Market Data Unavailable",
          "The server could not load candles for this symbol, so the script cannot be checked.",
        ),
      )
    }
    const closed = closedSeries(history.value, step, Date.now())
    if (closed.length === 0) {
      return err(
        new HttpProblem(
          422,
          "No Closed Candles",
          "No closed candle is available for this symbol and timeframe yet.",
        ),
      )
    }
    const run = this._runner.run(script.value.source, symbolId, timeframe, closed)
    if (!run.ok) {
      return err(
        new HttpProblem(500, "Script Run Failed", "The script could not be run on the server."),
      )
    }
    const firstError = run.value.errors[0]
    if (firstError !== undefined) {
      return err(
        new HttpProblem(422, "Script Did Not Run", `The script fails to run: ${firstError}`),
      )
    }
    return ok(run.value.conditions)
  }

  async create(
    userId: number,
    input: NewScriptAlert,
  ): Promise<Result<ScriptAlertRecord, HttpProblem>> {
    const conditions = await this.enumerateConditions(
      userId,
      input.scriptId,
      input.symbolId,
      input.timeframe,
    )
    if (!conditions.ok) {
      return conditions
    }
    if (conditions.value.length === 0) {
      return err(
        new HttpProblem(
          400,
          "No Alert Conditions",
          "The script declares no alertcondition(), so there is no signal to alert on.",
        ),
      )
    }
    if (!conditions.value.some((condition) => condition.title === input.conditionTitle)) {
      return err(
        new HttpProblem(
          400,
          "Unknown Alert Condition",
          `The script does not declare an alertcondition() titled "${input.conditionTitle}".`,
        ),
      )
    }
    const activeCount = await this._alerts().count({ where: { userId, isActive: true } })
    if (activeCount >= MAX_ACTIVE_SCRIPT_ALERTS) {
      return err(limitProblem())
    }
    const now = epochSecondsNow()
    const row = await this._alerts().save({
      userId,
      scriptId: input.scriptId,
      symbolId: input.symbolId,
      timeframe: input.timeframe,
      conditionTitle: input.conditionTitle,
      isActive: true,
      lastEvaluatedBarMs: null,
      createdAt: now,
      updatedAt: now,
      lastTriggeredAt: null,
    })
    if (!row) {
      return err(
        new HttpProblem(500, "Script Alert Not Saved", "The script alert could not be created."),
      )
    }
    const script = await this._scripts.getById(userId, input.scriptId)
    return ok(this._toRecord(row, script.ok ? script.value.name : ""))
  }

  async setActive(
    userId: number,
    alertId: number,
    active: boolean,
  ): Promise<Result<ScriptAlertRecord, HttpProblem>> {
    const alerts = this._alerts()
    const row = await alerts.findOne({ where: { id: alertId, userId } })
    if (!row) {
      return err(
        new HttpProblem(404, "Script Alert Not Found", "No script alert with this id exists."),
      )
    }
    if (active && !row.isActive) {
      const activeCount = await alerts.count({
        where: { userId, isActive: true, id: Not(alertId) },
      })
      if (activeCount >= MAX_ACTIVE_SCRIPT_ALERTS) {
        return err(limitProblem())
      }
    }
    row.isActive = active
    row.updatedAt = epochSecondsNow()
    const saved = await alerts.save(row)
    if (!saved) {
      return err(
        new HttpProblem(500, "Script Alert Not Saved", "The script alert could not be updated."),
      )
    }
    const names = await this._scriptNames([saved.scriptId])
    return ok(this._toRecord(saved, names.get(saved.scriptId) ?? ""))
  }

  async remove(userId: number, alertId: number): Promise<Result<void, HttpProblem>> {
    const owned = await this._alerts().findOne({
      where: { id: alertId, userId },
      select: { id: true },
    })
    if (!owned) {
      return err(
        new HttpProblem(404, "Script Alert Not Found", "No script alert with this id exists."),
      )
    }
    await this._triggers().delete({ scriptAlertId: alertId })
    await this._alerts().delete({ id: alertId, userId })
    return ok(undefined)
  }

  async listTriggers(
    userId: number,
    alertId: number,
    page: PageRequest,
  ): Promise<Result<Page<ScriptAlertTriggerRecord>, HttpProblem>> {
    const owned = await this._alerts().findOne({
      where: { id: alertId, userId },
      select: { id: true },
    })
    if (!owned) {
      return err(
        new HttpProblem(404, "Script Alert Not Found", "No script alert with this id exists."),
      )
    }
    const where: FindOptionsWhere<ScriptAlertTriggerEntity> = { scriptAlertId: alertId }
    if (page.cursor !== undefined) {
      where.id = MoreThan(page.cursor)
    }
    const rows = await this._triggers().find({
      where,
      order: { id: "ASC" },
      take: page.limit + 1,
    })
    const cut = cutPage(rows, page.limit)
    return ok({ items: cut.items.map(toTriggerRecord), nextCursor: cut.nextCursor })
  }

  async listActive(): Promise<readonly ActiveScriptAlert[]> {
    const rows = await this._alerts().find({
      where: { isActive: true },
      order: { id: "ASC" },
    })
    if (rows.length === 0) {
      return []
    }
    const scriptIds = [...new Set(rows.map((row) => row.scriptId))]
    const scripts = await this._db
      .getRepository(ScriptEntity)
      .find({ where: { id: In(scriptIds) } })
    const byId = new Map(scripts.map((script) => [script.id, script]))
    const active: ActiveScriptAlert[] = []
    for (const row of rows) {
      const script = byId.get(row.scriptId)
      if (script === undefined) {
        continue
      }
      active.push({ ...this._toRecord(row, script.name), source: script.source })
    }
    return active
  }

  // One transaction, so the history row and the alert's evaluated-bar
  // marker move together: a crash between them would re-report the bar.
  async recordTrigger(alertId: number, firing: ScriptAlertFiring): Promise<void> {
    const now = epochSecondsNow()
    await this._db.transaction(async (manager) => {
      await manager.getRepository(ScriptAlertTriggerEntity).save({
        scriptAlertId: alertId,
        barTimeMs: firing.barTimeMs,
        title: firing.title,
        message: firing.message,
        price: firing.price,
        triggeredAt: now,
      })
      await manager
        .getRepository(ScriptAlertEntity)
        .update(
          { id: alertId },
          { lastTriggeredAt: now, lastEvaluatedBarMs: firing.barTimeMs, updatedAt: now },
        )
    })
  }

  async markEvaluated(alertId: number, barTimeMs: number): Promise<void> {
    await this._alerts().update(
      { id: alertId },
      { lastEvaluatedBarMs: barTimeMs, updatedAt: epochSecondsNow() },
    )
  }

  private _toRecord(row: ScriptAlertEntity, scriptName: string): ScriptAlertRecord {
    return {
      id: row.id,
      scriptId: row.scriptId,
      scriptName,
      symbolId: row.symbolId,
      timeframe: row.timeframe,
      conditionTitle: row.conditionTitle,
      active: row.isActive,
      createdAt: row.createdAt,
      lastTriggeredAt: row.lastTriggeredAt,
      lastEvaluatedBarMs: row.lastEvaluatedBarMs,
    }
  }

  private async _scriptNames(scriptIds: readonly number[]): Promise<Map<number, string>> {
    const unique = [...new Set(scriptIds)]
    if (unique.length === 0) {
      return new Map()
    }
    const rows = await this._db
      .getRepository(ScriptEntity)
      .find({ where: { id: In(unique) }, select: { id: true, name: true } })
    return new Map(rows.map((row) => [row.id, row.name]))
  }

  private _alerts(): Repository<ScriptAlertEntity> {
    return this._db.getRepository(ScriptAlertEntity)
  }

  private _triggers(): Repository<ScriptAlertTriggerEntity> {
    return this._db.getRepository(ScriptAlertTriggerEntity)
  }
}
