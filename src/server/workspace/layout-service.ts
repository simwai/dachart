// Saved multi-chart layouts, per user.
// The state column holds JSON validated against the shared layout contract
// before it is written; reads narrow it back through the same contract, so a
// corrupt row can never reach the client as a trusted layout.

import { and, desc, eq, ne } from "drizzle-orm";
import { err, ok, type Result } from "super-result";

import type { LayoutView } from "../../shared/api-types.js";
import { parseLayoutState, type LayoutState } from "../../shared/layout.js";
import { epochSecondsNow, type Database } from "../db/client.js";
import { layout, type LayoutRow } from "../db/schema.js";
import { HttpProblem } from "../errors.js";

const MAX_NAME_LENGTH = 60;

function decodeState(row: LayoutRow): LayoutState | undefined {
  try {
    return parseLayoutState(JSON.parse(row.state) as unknown);
  } catch {
    return undefined;
  }
}

function toView(row: LayoutRow, state: LayoutState): LayoutView {
  return {
    id: row.id,
    name: row.name,
    state,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function validateName(name: string): HttpProblem | undefined {
  if (name.trim().length === 0 || name.length > MAX_NAME_LENGTH) {
    return new HttpProblem(
      400,
      "Invalid Layout Name",
      `The layout name must be 1 to ${MAX_NAME_LENGTH} characters.`,
    );
  }
  return undefined;
}

export class LayoutService {
  private readonly _db: Database;

  constructor(db: Database) {
    this._db = db;
  }

  /** All of the user's layouts, most recently updated first. */
  async list(userId: number): Promise<LayoutView[]> {
    const rows = await this._db
      .select()
      .from(layout)
      .where(eq(layout.userId, userId))
      .orderBy(desc(layout.updatedAt), desc(layout.id));
    const views: LayoutView[] = [];
    for (const row of rows) {
      const state = decodeState(row);
      if (state) {
        views.push(toView(row, state));
      }
    }
    return views;
  }

  async create(
    userId: number,
    name: string,
    state: LayoutState,
  ): Promise<Result<LayoutView, HttpProblem>> {
    const invalid = validateName(name);
    if (invalid) {
      return err(invalid);
    }
    const clash = await this._findByName(userId, name);
    if (clash) {
      return err(
        new HttpProblem(409, "Layout Name Taken", "A layout with this name already exists."),
      );
    }
    const now = epochSecondsNow();
    const inserted = await this._db
      .insert(layout)
      .values({ userId, name, state: JSON.stringify(state), createdAt: now, updatedAt: now })
      .returning();
    const row = inserted[0];
    if (!row) {
      return err(new HttpProblem(500, "Layout Not Saved", "The layout could not be created."));
    }
    return ok(toView(row, state));
  }

  async update(
    userId: number,
    layoutId: number,
    name: string,
    state: LayoutState,
  ): Promise<Result<LayoutView, HttpProblem>> {
    const invalid = validateName(name);
    if (invalid) {
      return err(invalid);
    }
    const existing = await this._findOwned(userId, layoutId);
    if (!existing) {
      return err(new HttpProblem(404, "Layout Not Found", "No layout with this id exists."));
    }
    const clash = await this._db
      .select({ id: layout.id })
      .from(layout)
      .where(and(eq(layout.userId, userId), eq(layout.name, name), ne(layout.id, layoutId)))
      .limit(1);
    if (clash.length > 0) {
      return err(
        new HttpProblem(409, "Layout Name Taken", "A layout with this name already exists."),
      );
    }
    const now = epochSecondsNow();
    const updated = await this._db
      .update(layout)
      .set({ name, state: JSON.stringify(state), updatedAt: now })
      .where(and(eq(layout.id, layoutId), eq(layout.userId, userId)))
      .returning();
    const row = updated[0];
    if (!row) {
      return err(new HttpProblem(404, "Layout Not Found", "No layout with this id exists."));
    }
    return ok(toView(row, state));
  }

  async remove(userId: number, layoutId: number): Promise<Result<void, HttpProblem>> {
    const deleted = await this._db
      .delete(layout)
      .where(and(eq(layout.id, layoutId), eq(layout.userId, userId)))
      .returning({ id: layout.id });
    if (deleted.length === 0) {
      return err(new HttpProblem(404, "Layout Not Found", "No layout with this id exists."));
    }
    return ok(undefined);
  }

  private async _findByName(userId: number, name: string): Promise<LayoutRow | undefined> {
    const rows = await this._db
      .select()
      .from(layout)
      .where(and(eq(layout.userId, userId), eq(layout.name, name)))
      .limit(1);
    return rows[0];
  }

  private async _findOwned(userId: number, layoutId: number): Promise<LayoutRow | undefined> {
    const rows = await this._db
      .select()
      .from(layout)
      .where(and(eq(layout.id, layoutId), eq(layout.userId, userId)))
      .limit(1);
    return rows[0];
  }
}
