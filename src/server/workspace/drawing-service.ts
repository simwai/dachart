// Manual drawings, persisted per layout, per user.
// The state column holds JSON validated against the shared drawing contract
// before it is written; reads narrow it back through the same contract, so a
// corrupt row is treated as an empty set and can never reach the client as
// trusted drawings.
// Ids are numeric inside the server; the HTTP boundary renders them as
// opaque strings on the wire (see shared/api-types).

import { and, eq } from "drizzle-orm";
import { err, ok, type Result } from "super-result";

import { parseDrawingSet, type Drawing, type DrawingSet } from "../../shared/drawing.js";
import { epochSecondsNow, type Database } from "../db/client.js";
import { drawing, layout, type DrawingRow, type LayoutRow } from "../db/schema.js";
import { HttpProblem } from "../errors.js";

/** The drawings of one layout as the service returns them (wire view: DrawingsResponse). */
export interface DrawingsRecord {
  readonly layoutId: number;
  readonly drawings: readonly Drawing[];
}

function decodeSet(row: DrawingRow): DrawingSet {
  try {
    return parseDrawingSet(JSON.parse(row.state) as unknown) ?? { drawings: [] };
  } catch {
    return { drawings: [] };
  }
}

function toRecord(layoutId: number, set: DrawingSet): DrawingsRecord {
  return { layoutId, drawings: set.drawings };
}

export class DrawingService {
  private readonly _db: Database;

  constructor(db: Database) {
    this._db = db;
  }

  /** The drawings stored for the layout, or an empty set when none exist yet. */
  async get(userId: number, layoutId: number): Promise<Result<DrawingsRecord, HttpProblem>> {
    const owned = await this._findOwnedLayout(userId, layoutId);
    if (!owned) {
      return err(new HttpProblem(404, "Layout Not Found", "No layout with this id exists."));
    }
    const row = await this._findByLayout(layoutId);
    if (!row) {
      return ok(toRecord(layoutId, { drawings: [] }));
    }
    return ok(toRecord(layoutId, decodeSet(row)));
  }

  /** Replace the layout's drawings in full, creating the row on first save. */
  async replace(
    userId: number,
    layoutId: number,
    set: DrawingSet,
  ): Promise<Result<DrawingsRecord, HttpProblem>> {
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
    return ok(toRecord(layoutId, set));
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
