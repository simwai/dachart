// Manual drawings, persisted per layout, per user.
// The state column holds JSON validated against the shared drawing contract
// before it is written; reads narrow it back through the same contract, so a
// corrupt row is treated as an empty set and can never reach the client as
// trusted drawings.

import { and, eq } from "drizzle-orm";
import { err, ok, type Result } from "super-result";

import type { DrawingsResponse } from "../../shared/api-types.js";
import { parseDrawingSet, type DrawingSet } from "../../shared/drawing.js";
import { epochSecondsNow, type Database } from "../db/client.js";
import { drawing, layout, type DrawingRow, type LayoutRow } from "../db/schema.js";
import { HttpProblem } from "../errors.js";

function decodeSet(row: DrawingRow): DrawingSet {
  try {
    return parseDrawingSet(JSON.parse(row.state) as unknown) ?? { drawings: [] };
  } catch {
    return { drawings: [] };
  }
}

function toResponse(layoutId: number, set: DrawingSet): DrawingsResponse {
  return { layoutId, drawings: set.drawings };
}

export class DrawingService {
  private readonly _db: Database;

  constructor(db: Database) {
    this._db = db;
  }

  /** The drawings stored for the layout, or an empty set when none exist yet. */
  async get(userId: number, layoutId: number): Promise<Result<DrawingsResponse, HttpProblem>> {
    const owned = await this._findOwnedLayout(userId, layoutId);
    if (!owned) {
      return err(new HttpProblem(404, "Layout Not Found", "No layout with this id exists."));
    }
    const row = await this._findByLayout(layoutId);
    if (!row) {
      return ok(toResponse(layoutId, { drawings: [] }));
    }
    return ok(toResponse(layoutId, decodeSet(row)));
  }

  /** Replace the layout's drawings in full, creating the row on first save. */
  async replace(
    userId: number,
    layoutId: number,
    set: DrawingSet,
  ): Promise<Result<DrawingsResponse, HttpProblem>> {
    const owned = await this._findOwnedLayout(userId, layoutId);
    if (!owned) {
      return err(new HttpProblem(404, "Layout Not Found", "No layout with this id exists."));
    }
    const now = epochSecondsNow();
    const existing = await this._findByLayout(layoutId);
    if (existing) {
      await this._db
        .update(drawing)
        .set({ state: JSON.stringify(set), updatedAt: now })
        .where(eq(drawing.id, existing.id));
    } else {
      await this._db
        .insert(drawing)
        .values({ userId, layoutId, state: JSON.stringify(set), createdAt: now, updatedAt: now });
    }
    return ok(toResponse(layoutId, set));
  }

  private async _findOwnedLayout(userId: number, layoutId: number): Promise<LayoutRow | undefined> {
    const rows = await this._db
      .select()
      .from(layout)
      .where(and(eq(layout.id, layoutId), eq(layout.userId, userId)))
      .limit(1);
    return rows[0];
  }

  private async _findByLayout(layoutId: number): Promise<DrawingRow | undefined> {
    const rows = await this._db
      .select()
      .from(drawing)
      .where(eq(drawing.layoutId, layoutId))
      .limit(1);
    return rows[0];
  }
}
