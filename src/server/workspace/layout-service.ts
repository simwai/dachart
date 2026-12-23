// Saved multi-chart layouts, per user.
// The state column holds JSON validated against the shared layout contract
// before it is written; reads narrow it back through the same contract, so a
// corrupt row can never reach the client as a trusted layout.
// Ids are numeric inside the server; the HTTP boundary renders them as
// opaque strings on the wire (see shared/api-types).

import { and, desc, eq, lt, ne } from "drizzle-orm";
import { err, ok, type Result } from "super-result";

import { parseLayoutState, type LayoutState } from "../../shared/layout.js";
import { epochSecondsNow, type Database } from "../db/client.js";
import { layout, type LayoutRow } from "../db/schema.js";
import { HttpProblem } from "../errors.js";
import { cutPage, type Page, type PageRequest } from "./pagination.js";

const MAX_NAME_LENGTH = 60;

/** A saved layout as the service returns it (wire view: LayoutView). */
export interface LayoutRecord {
  readonly id: number;
  readonly name: string;
  readonly state: LayoutState;
  readonly createdAt: string;
  readonly updatedAt: string;
}

function decodeState(row: LayoutRow): LayoutState | undefined {
  try {
    return parseLayoutState(JSON.parse(row.state) as unknown);
  } catch {
    return undefined;
  }
}

function toRecord(row: LayoutRow, state: LayoutState): LayoutRecord {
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

  /**
   * One page of the user's layouts, newest first. The order is by id
   * (descending) so cursor pages are stable; rows whose stored state no
   * longer decodes are skipped, but the cursor still advances past them
   * (it is cut from the fetched rows, before filtering).
   */
  async list(userId: number, page: PageRequest): Promise<Page<LayoutRecord>> {
    const rows = await this._db
      .select()
      .from(layout)
      .where(
        and(
          eq(layout.userId, userId),
          page.cursor !== undefined ? lt(layout.id, page.cursor) : undefined,
        ),
      )
      .orderBy(desc(layout.id))
      .limit(page.limit + 1);
    const cut = cutPage(rows, page.limit);
    const items: LayoutRecord[] = [];
    for (const row of cut.items) {
      const state = decodeState(row);
      if (state) {
        items.push(toRecord(row, state));
      }
    }
    return { items, nextCursor: cut.nextCursor };
  }

  async create(
    userId: number,
    name: string,
    state: LayoutState,
  ): Promise<Result<LayoutRecord, HttpProblem>> {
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
    return ok(toRecord(row, state));
  }

  async update(
    userId: number,
    layoutId: number,
    name: string,
    state: LayoutState,
  ): Promise<Result<LayoutRecord, HttpProblem>> {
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
    return ok(toRecord(row, state));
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
