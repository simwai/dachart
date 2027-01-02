import { inject, injectable } from 'tsyringe'
import { DATABASE } from '../composition-tokens.js'
import { err, ok, type Result } from 'super-result'
import { LessThan, type FindOptionsWhere, type Repository } from 'typeorm'

import {
  seriesBandSchema,
  seriesLineSchema,
  seriesMarkerSchema,
  seriesPlacementSchema,
  type PushSeriesRequest,
} from '@dachart/shared/results.js'
import { type SeriesPlotView } from '@dachart/shared/series-plot-view.interface.js'
import { z } from 'zod'

import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'
import { ResultPackageEntity } from '../db/result-package-entity.js'
import { SeriesPlotEntity } from '../db/series-plot-entity.js'
import { HttpProblem } from '../http/http-problem.js'
import { cutPage } from '../workspace/pagination.js'
import { type Page } from '../workspace/page.interface.js'
import { type PageRequest } from '../workspace/page-request.interface.js'

const payloadSchema = z.object({
  lines: z.array(seriesLineSchema),
  bands: z.array(seriesBandSchema),
  markers: z.array(seriesMarkerSchema),
})

type SeriesPayload = z.infer<typeof payloadSchema>

function decodePayload(text: string): SeriesPayload {
  try {
    const parsed = payloadSchema.safeParse(JSON.parse(text) as unknown)
    return parsed.success ? parsed.data : { lines: [], bands: [], markers: [] }
  } catch {
    return { lines: [], bands: [], markers: [] }
  }
}

function toView(row: SeriesPlotEntity): SeriesPlotView {
  const payload = decodePayload(row.payload)
  const placement = seriesPlacementSchema.safeParse(row.placement)
  return {
    id: String(row.id),
    resultId: row.resultPackageId === null ? null : String(row.resultPackageId),
    title: row.title,
    symbolId: row.symbolId,
    source: row.source === 'yahoo' ? 'yahoo' : 'bybit',
    timeframe: row.timeframe,
    placement: placement.success ? placement.data : 'overlay',
    lines: payload.lines,
    bands: payload.bands,
    markers: payload.markers,
    createdAt: row.createdAt,
  }
}

@injectable()
export class SeriesPlotService {
  private readonly _db: Database

  constructor(@inject(DATABASE) db: Database) {
    this._db = db
  }

  async list(
    userId: number,
    page: PageRequest,
    resultId: number | undefined,
  ): Promise<Page<SeriesPlotView>> {
    const where: FindOptionsWhere<SeriesPlotEntity> = { userId }
    if (resultId !== undefined) {
      where.resultPackageId = resultId
    }
    if (page.cursor !== undefined) {
      where.id = LessThan(page.cursor)
    }
    const rows = await this._plots().find({
      where,
      order: { id: 'DESC' },
      take: page.limit + 1,
    })
    const cut = cutPage(rows, page.limit)
    return { items: cut.items.map(toView), nextCursor: cut.nextCursor }
  }

  async create(
    userId: number,
    request: PushSeriesRequest,
  ): Promise<Result<SeriesPlotView, HttpProblem>> {
    let resultPackageId: number | null = null
    if (request.resultId !== undefined) {
      const parsedId = Number(request.resultId)
      if (!Number.isInteger(parsedId) || parsedId < 1) {
        return err(
          new HttpProblem(400, 'Invalid Result Id', 'resultId must be the id of a result package.'),
        )
      }
      // A plot may only hang on a run the same user owns: attaching to a
      // foreign run would leak that the run exists.
      const owned = await this._db
        .getRepository(ResultPackageEntity)
        .findOne({ where: { id: parsedId, userId }, select: { id: true } })
      if (!owned) {
        return err(
          new HttpProblem(404, 'Result Not Found', 'No result package with this id exists.'),
        )
      }
      resultPackageId = parsedId
    }
    const payload: SeriesPayload = {
      lines: [...request.lines],
      bands: [...request.bands],
      markers: [...request.markers],
    }
    const row = await this._plots().save({
      userId,
      resultPackageId,
      title: request.title,
      symbolId: request.symbolId,
      source: request.source,
      timeframe: request.timeframe,
      placement: request.placement,
      payload: JSON.stringify(payload),
      createdAt: epochSecondsNow(),
    })
    if (!row) {
      return err(new HttpProblem(500, 'Plot Not Saved', 'The series plot could not be stored.'))
    }
    return ok(toView(row))
  }

  async get(userId: number, plotId: number): Promise<Result<SeriesPlotView, HttpProblem>> {
    const row = await this._plots().findOne({ where: { id: plotId, userId } })
    if (!row) {
      return err(new HttpProblem(404, 'Plot Not Found', 'No series plot with this id exists.'))
    }
    return ok(toView(row))
  }

  private _plots(): Repository<SeriesPlotEntity> {
    return this._db.getRepository(SeriesPlotEntity)
  }
}
