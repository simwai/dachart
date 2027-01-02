import { inject, injectable } from 'tsyringe'
import { DATABASE } from '../composition-tokens.js'
import { err, ok, type Result } from 'super-result'
import { LessThan, type FindOptionsWhere, type Repository } from 'typeorm'
import { z } from 'zod'

import {
  equityPointSchema,
  equityUnitSchema,
  resultMetricsSchema,
  resultParameterValueSchema,
  resultTradeSchema,
  runKindSchema,
  type PushResultRequest,
} from '@dachart/shared/results.js'
import { type ResultDetailView } from '@dachart/shared/result-detail-view.interface.js'
import { type ResultSummaryView } from '@dachart/shared/result-summary-view.interface.js'
import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'
import { ResultPackageEntity } from '../db/result-package-entity.js'
import { SeriesPlotEntity } from '../db/series-plot-entity.js'
import { HttpProblem } from '../http/http-problem.js'
import { cutPage } from '../workspace/pagination.js'
import { type Page } from '../workspace/page.interface.js'
import { type PageRequest } from '../workspace/page-request.interface.js'

// The JSON columns are written only from schema-validated requests, so a
// decode failure means the row was damaged outside the API; the parse
// fallbacks below keep one damaged row from taking the whole list down.
function decodeJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

function toSummary(row: ResultPackageEntity): ResultSummaryView {
  const metrics = resultMetricsSchema.safeParse(decodeJson(row.metrics))
  const trades = resultTradeSchema.array().safeParse(decodeJson(row.trades))
  const runKind = runKindSchema.safeParse(row.runKind)
  return {
    id: String(row.id),
    title: row.title,
    strategyName: row.strategyName,
    symbolId: row.symbolId,
    source: row.source === 'yahoo' ? 'yahoo' : 'bybit',
    timeframe: row.timeframe,
    fidelityLabel: row.fidelityLabel,
    fillModel: row.fillModel,
    universe: row.universe ?? null,
    runKind: runKind.success ? runKind.data : 'backtest',
    metrics: metrics.success ? metrics.data : {},
    tradeCount: trades.success ? trades.data.length : 0,
    createdAt: row.createdAt,
  }
}

const parametersSchema = z.record(z.string(), resultParameterValueSchema)

function toDetail(row: ResultPackageEntity): ResultDetailView {
  const summary = toSummary(row)
  const parameters = parametersSchema.safeParse(decodeJson(row.parameters))
  const equityUnit = equityUnitSchema.safeParse(row.equityUnit)
  const equityCurve = equityPointSchema.array().safeParse(decodeJson(row.equityCurve))
  const trades = resultTradeSchema.array().safeParse(decodeJson(row.trades))
  return {
    ...summary,
    parameters: parameters.success ? parameters.data : {},
    equityUnit: equityUnit.success ? equityUnit.data : 'R',
    equityCurve: equityCurve.success ? equityCurve.data : [],
    trades: trades.success ? trades.data : [],
  }
}

@injectable()
export class ResultService {
  private readonly _db: Database

  constructor(@inject(DATABASE) db: Database) {
    this._db = db
  }

  async list(userId: number, page: PageRequest): Promise<Page<ResultSummaryView>> {
    const where: FindOptionsWhere<ResultPackageEntity> = { userId }
    if (page.cursor !== undefined) {
      where.id = LessThan(page.cursor)
    }
    const rows = await this._results().find({
      where,
      order: { id: 'DESC' },
      take: page.limit + 1,
    })
    const cut = cutPage(rows, page.limit)
    return { items: cut.items.map(toSummary), nextCursor: cut.nextCursor }
  }

  async create(
    userId: number,
    request: PushResultRequest,
  ): Promise<Result<ResultDetailView, HttpProblem>> {
    const row = await this._results().save({
      userId,
      title: request.title,
      strategyName: request.strategyName,
      symbolId: request.symbolId,
      source: request.source,
      timeframe: request.timeframe,
      fidelityLabel: request.fidelityLabel,
      fillModel: request.fillModel,
      universe: request.universe ?? null,
      runKind: request.runKind,
      parameters: JSON.stringify(request.parameters),
      metrics: JSON.stringify(request.metrics),
      equityUnit: request.equityUnit,
      equityCurve: JSON.stringify(request.equityCurve),
      trades: JSON.stringify(request.trades),
      createdAt: epochSecondsNow(),
    })
    if (!row) {
      return err(
        new HttpProblem(500, 'Result Not Saved', 'The result package could not be stored.'),
      )
    }
    return ok(toDetail(row))
  }

  async get(userId: number, resultId: number): Promise<Result<ResultDetailView, HttpProblem>> {
    const row = await this._results().findOne({ where: { id: resultId, userId } })
    if (!row) {
      return err(new HttpProblem(404, 'Result Not Found', 'No result package with this id exists.'))
    }
    return ok(toDetail(row))
  }

  async remove(userId: number, resultId: number): Promise<Result<void, HttpProblem>> {
    const owned = await this._results().findOne({
      where: { id: resultId, userId },
      select: { id: true },
    })
    if (!owned) {
      return err(new HttpProblem(404, 'Result Not Found', 'No result package with this id exists.'))
    }
    // Plots outlive their run as standalone series: detach them first,
    // because the foreign key would otherwise refuse the delete.
    await this._db
      .getRepository(SeriesPlotEntity)
      .update({ resultPackageId: resultId, userId }, { resultPackageId: null })
    await this._results().delete({ id: resultId, userId })
    return ok(undefined)
  }

  private _results(): Repository<ResultPackageEntity> {
    return this._db.getRepository(ResultPackageEntity)
  }
}
