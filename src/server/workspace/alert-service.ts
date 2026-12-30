import { err, ok, type Result } from "super-result"
import { MoreThan, type FindOptionsWhere, type Repository } from "typeorm"

import type { AlertCondition } from "../../shared/alert.js"
import { epochSecondsNow, type Database } from "../db/client.js"
import { AlertTriggerEntity } from "../db/alert-trigger-entity.js"
import { PriceAlertEntity } from "../db/price-alert-entity.js"
import { HttpProblem } from "../errors.js"
import { cutPage, type Page, type PageRequest } from "./pagination.js"

export interface PriceAlertRecord {
  readonly id: number
  readonly symbolId: string
  readonly timeframe: string
  readonly condition: AlertCondition
  readonly level: number
  readonly active: boolean
  readonly createdAt: string
  readonly lastTriggeredAt: string | null
}

export interface AlertTriggerRecord {
  readonly id: number
  readonly alertId: number
  readonly triggeredAt: string
  readonly price: number
}

export interface NewAlert {
  readonly symbolId: string
  readonly timeframe: string
  readonly condition: AlertCondition
  readonly level: number
}

function toRecord(row: PriceAlertEntity): PriceAlertRecord {
  return {
    id: row.id,
    symbolId: row.symbolId,
    timeframe: row.timeframe,
    condition: row.condition === "crosses_below" ? "crosses_below" : "crosses_above",
    level: row.level,
    active: row.isActive,
    createdAt: row.createdAt,
    lastTriggeredAt: row.lastTriggeredAt,
  }
}

function toTriggerRecord(row: AlertTriggerEntity): AlertTriggerRecord {
  return {
    id: row.id,
    alertId: row.alertId,
    triggeredAt: row.triggeredAt,
    price: row.price,
  }
}

export class AlertService {
  private readonly _db: Database

  constructor(db: Database) {
    this._db = db
  }

  async list(userId: number, page: PageRequest): Promise<Page<PriceAlertRecord>> {
    const where: FindOptionsWhere<PriceAlertEntity> = { userId }
    if (page.cursor !== undefined) {
      where.id = MoreThan(page.cursor)
    }
    const rows = await this._alerts().find({
      where,
      order: { id: "ASC" },
      take: page.limit + 1,
    })
    const cut = cutPage(rows, page.limit)
    return { items: cut.items.map(toRecord), nextCursor: cut.nextCursor }
  }

  async create(userId: number, input: NewAlert): Promise<Result<PriceAlertRecord, HttpProblem>> {
    const now = epochSecondsNow()
    const row = await this._alerts().save({
      userId,
      symbolId: input.symbolId,
      timeframe: input.timeframe,
      condition: input.condition,
      level: input.level,
      isActive: true,
      createdAt: now,
      updatedAt: now,
      lastTriggeredAt: null,
    })
    if (!row) {
      return err(new HttpProblem(500, "Alert Not Saved", "The alert could not be created."))
    }
    return ok(toRecord(row))
  }

  async setActive(
    userId: number,
    alertId: number,
    active: boolean,
  ): Promise<Result<PriceAlertRecord, HttpProblem>> {
    const alerts = this._alerts()
    const row = await alerts.findOne({ where: { id: alertId, userId } })
    if (!row) {
      return err(new HttpProblem(404, "Alert Not Found", "No alert with this id exists."))
    }
    row.isActive = active
    row.updatedAt = epochSecondsNow()
    const saved = await alerts.save(row)
    if (!saved) {
      return err(new HttpProblem(500, "Alert Not Saved", "The alert could not be updated."))
    }
    return ok(toRecord(saved))
  }

  async remove(userId: number, alertId: number): Promise<Result<void, HttpProblem>> {
    const owned = await this._alerts().findOne({
      where: { id: alertId, userId },
      select: { id: true },
    })
    if (!owned) {
      return err(new HttpProblem(404, "Alert Not Found", "No alert with this id exists."))
    }
    // The trigger history goes first: the foreign key has no cascade, so
    // deleting the alert ahead of its history would fail the constraint.
    await this._triggers().delete({ alertId })
    await this._alerts().delete({ id: alertId, userId })
    return ok(undefined)
  }

  async listTriggers(
    userId: number,
    alertId: number,
    page: PageRequest,
  ): Promise<Result<Page<AlertTriggerRecord>, HttpProblem>> {
    const owned = await this._alerts().findOne({
      where: { id: alertId, userId },
      select: { id: true },
    })
    if (!owned) {
      return err(new HttpProblem(404, "Alert Not Found", "No alert with this id exists."))
    }
    const where: FindOptionsWhere<AlertTriggerEntity> = { alertId }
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

  async listActive(): Promise<readonly PriceAlertRecord[]> {
    const rows = await this._alerts().find({
      where: { isActive: true },
      order: { id: "ASC" },
    })
    return rows.map(toRecord)
  }

  // One transaction, because the history row and the alert's own state
  // must never disagree about whether the alert fired; the alert also
  // switches off here, which is what makes v1 alerts one-shot.
  async recordTrigger(alertId: number, price: number): Promise<void> {
    const now = epochSecondsNow()
    await this._db.transaction(async (manager) => {
      await manager.getRepository(AlertTriggerEntity).save({
        alertId,
        triggeredAt: now,
        price,
      })
      await manager
        .getRepository(PriceAlertEntity)
        .update({ id: alertId }, { isActive: false, lastTriggeredAt: now, updatedAt: now })
    })
  }

  private _alerts(): Repository<PriceAlertEntity> {
    return this._db.getRepository(PriceAlertEntity)
  }

  private _triggers(): Repository<AlertTriggerEntity> {
    return this._db.getRepository(AlertTriggerEntity)
  }
}
