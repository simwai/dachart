import { err, ok, type Result } from "super-result"
import { IsNull, type Repository } from "typeorm"

import { parseDrawingSet, type Drawing } from "../../shared/drawing.js"
import {
  LEGACY_STUDY_ID,
  parseLayoutState,
  studiesOfPane,
  type LayoutState,
} from "../../shared/layout.js"
import {
  publishShareSnapshotRequestSchema,
  type PublishedPane,
  type PublishShareSnapshotRequest,
} from "../../shared/share.js"
import { epochSecondsNow, type Database } from "../db/client.js"
import { DrawingEntity } from "../db/drawing-entity.js"
import { LayoutEntity } from "../db/layout-entity.js"
import { LayoutShareEntity } from "../db/layout-share-entity.js"
import { ShareSnapshotEntity } from "../db/share-snapshot-entity.js"
import { HttpProblem } from "../errors.js"
import type { LayoutService } from "./layout-service.js"
import { generateShareToken, hashShareToken, isShareToken } from "./share-token.js"

export interface ShareLinkRecord {
  readonly id: number
  readonly layoutId: number
  readonly createdAt: string
  readonly revokedAt: string | null
}

export interface CreatedShare {
  readonly record: ShareLinkRecord
  readonly token: string
}

export interface ResolvedShare {
  readonly layoutName: string
  readonly publishedAt: string
  readonly panes: readonly PublishedPane[]
  readonly drawings: readonly Drawing[]
}

export interface SharePaneRef {
  readonly symbolId: string
  readonly source: string
  readonly timeframe: string
}

function toLinkRecord(row: LayoutShareEntity): ShareLinkRecord {
  return { id: row.id, layoutId: row.layoutId, createdAt: row.createdAt, revokedAt: row.revokedAt }
}

// A layout whose owner never published carries its studies as names
// with empty outputs: the link already works, and the outputs appear
// with the first publish instead of the link failing until then.
function unpublishedPanes(state: LayoutState): PublishedPane[] {
  return state.panes.map((pane) => ({
    symbolId: pane.symbolId,
    source: pane.source,
    timeframe: pane.timeframe,
    chartType: pane.chartType,
    ...(pane.scale !== undefined ? { scale: pane.scale } : {}),
    ...(pane.stackOrder !== undefined ? { stackOrder: pane.stackOrder } : {}),
    ...(pane.subPaneFirst !== undefined ? { subPaneFirst: pane.subPaneFirst } : {}),
    studies: studiesOfPane(pane).map((study) => ({
      instanceId: study.id ?? LEGACY_STUDY_ID,
      name: study.name,
      inputs: [],
      series: [],
      fills: [],
      drawings: [],
      tables: [],
      trades: [],
      candles: [],
    })),
  }))
}

export class ShareService {
  private readonly _db: Database
  private readonly _layouts: LayoutService

  constructor(db: Database, layouts: LayoutService) {
    this._db = db
    this._layouts = layouts
  }

  async create(userId: number, layoutId: number): Promise<Result<CreatedShare, HttpProblem>> {
    const layout = await this._layouts.get(userId, layoutId)
    if (!layout.ok) {
      return err(layout.error)
    }
    const token = generateShareToken()
    const row = await this._shares().save({
      layoutId,
      userId,
      tokenHash: hashShareToken(token),
      createdAt: epochSecondsNow(),
      revokedAt: null,
    })
    if (!row) {
      return err(new HttpProblem(500, "Share Not Saved", "The share link could not be created."))
    }
    return ok({ record: toLinkRecord(row), token })
  }

  async list(userId: number, layoutId: number): Promise<Result<ShareLinkRecord[], HttpProblem>> {
    const layout = await this._layouts.get(userId, layoutId)
    if (!layout.ok) {
      return err(layout.error)
    }
    const rows = await this._shares().find({
      where: { layoutId, userId },
      order: { id: "DESC" },
    })
    return ok(rows.map(toLinkRecord))
  }

  async revoke(
    userId: number,
    layoutId: number,
    shareId: number,
  ): Promise<Result<ShareLinkRecord, HttpProblem>> {
    const row = await this._shares().findOne({ where: { id: shareId, layoutId, userId } })
    if (!row) {
      return err(new HttpProblem(404, "Share Not Found", "No share link with this id exists."))
    }
    if (row.revokedAt !== null) {
      return ok(toLinkRecord(row))
    }
    // Revocation is a stored timestamp checked on every resolve, so a
    // revoked link dies with the very next request, not at some cache
    // boundary.
    const saved = await this._shares().save({ ...row, revokedAt: epochSecondsNow() })
    if (!saved) {
      return err(new HttpProblem(500, "Share Not Saved", "The share link could not be revoked."))
    }
    return ok(toLinkRecord(saved))
  }

  async publish(
    userId: number,
    layoutId: number,
    request: PublishShareSnapshotRequest,
  ): Promise<Result<{ publishedAt: string }, HttpProblem>> {
    const layout = await this._layouts.get(userId, layoutId)
    if (!layout.ok) {
      return err(layout.error)
    }
    const mismatch = snapshotMismatch(layout.value.state, request)
    if (mismatch !== undefined) {
      return err(new HttpProblem(400, "Snapshot Mismatch", mismatch))
    }
    const now = epochSecondsNow()
    const payload = JSON.stringify(request)
    const existing = await this._snapshots().findOne({ where: { layoutId } })
    if (existing) {
      await this._snapshots().save({
        ...existing,
        publishedByUserId: userId,
        payload,
        publishedAt: now,
      })
    } else {
      await this._snapshots().save({
        layoutId,
        publishedByUserId: userId,
        payload,
        publishedAt: now,
      })
    }
    return ok({ publishedAt: now })
  }

  /**
   * The public read behind a share token. Every failure — unknown
   * token, revoked token, deleted layout — is the same undefined, so
   * the route answers one undifferentiated 404 and a probe learns
   * nothing about which links exist.
   */
  async resolve(token: string): Promise<ResolvedShare | undefined> {
    const share = await this._activeShare(token)
    if (!share) {
      return undefined
    }
    const layout = await this._layoutRow(share.layoutId)
    if (!layout) {
      return undefined
    }
    const state = parseLayoutStateJson(layout.state)
    if (!state) {
      return undefined
    }
    const snapshot = await this._snapshots().findOne({ where: { layoutId: share.layoutId } })
    const drawings = await this._drawingsFor(share.layoutId)
    if (!snapshot) {
      return {
        layoutName: layout.name,
        publishedAt: share.createdAt,
        panes: unpublishedPanes(state),
        drawings,
      }
    }
    const parsed = publishShareSnapshotRequestSchema.safeParse(parseJson(snapshot.payload))
    if (!parsed.success) {
      return undefined
    }
    return {
      layoutName: layout.name,
      publishedAt: snapshot.publishedAt,
      panes: parsed.data.panes,
      drawings,
    }
  }

  /** The panes a share token entitles a visitor to read candles for. */
  async resolvePanes(token: string): Promise<readonly SharePaneRef[] | undefined> {
    const share = await this._activeShare(token)
    if (!share) {
      return undefined
    }
    const layout = await this._layoutRow(share.layoutId)
    if (!layout) {
      return undefined
    }
    const state = parseLayoutStateJson(layout.state)
    if (!state) {
      return undefined
    }
    return state.panes.map((pane) => ({
      symbolId: pane.symbolId,
      source: pane.source,
      timeframe: pane.timeframe,
    }))
  }

  private async _activeShare(token: string): Promise<LayoutShareEntity | undefined> {
    if (!isShareToken(token)) {
      return undefined
    }
    const row = await this._shares().findOne({
      where: { tokenHash: hashShareToken(token), revokedAt: IsNull() },
    })
    return row ?? undefined
  }

  private async _layoutRow(layoutId: number): Promise<LayoutEntity | undefined> {
    const row = await this._db.getRepository(LayoutEntity).findOne({ where: { id: layoutId } })
    return row ?? undefined
  }

  private async _drawingsFor(layoutId: number): Promise<readonly Drawing[]> {
    const row = await this._db.getRepository(DrawingEntity).findOne({ where: { layoutId } })
    if (!row) {
      return []
    }
    try {
      return parseDrawingSet(JSON.parse(row.state) as unknown)?.drawings ?? []
    } catch {
      return []
    }
  }

  private _shares(): Repository<LayoutShareEntity> {
    return this._db.getRepository(LayoutShareEntity)
  }

  private _snapshots(): Repository<ShareSnapshotEntity> {
    return this._db.getRepository(ShareSnapshotEntity)
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

function parseLayoutStateJson(text: string): LayoutState | undefined {
  const parsed = parseJson(text)
  return parsed === undefined ? undefined : parseLayoutState(parsed)
}

/**
 * A snapshot must describe the layout it is published under: same
 * panes, same symbols and timeframes, and study outputs only for
 * study instances the layout actually carries. Anything else would
 * let a publish put arbitrary content under a layout's links.
 */
function snapshotMismatch(
  state: LayoutState,
  request: PublishShareSnapshotRequest,
): string | undefined {
  if (request.panes.length !== state.panes.length) {
    return "The snapshot's pane count does not match the layout."
  }
  for (const [index, pane] of state.panes.entries()) {
    const published = request.panes[index]
    if (!published) {
      return "The snapshot is missing a pane of the layout."
    }
    if (
      published.symbolId !== pane.symbolId ||
      published.source !== pane.source ||
      published.timeframe !== pane.timeframe ||
      published.chartType !== pane.chartType
    ) {
      return `Snapshot pane ${index + 1} does not match the layout's pane.`
    }
    const known = new Set(studiesOfPane(pane).map((study) => study.id ?? LEGACY_STUDY_ID))
    for (const study of published.studies) {
      if (!known.has(study.instanceId)) {
        return `Snapshot pane ${index + 1} carries outputs for a study the layout does not have.`
      }
    }
  }
  return undefined
}
