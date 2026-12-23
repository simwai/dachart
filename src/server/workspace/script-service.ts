// Saved Pine scripts, per user.
// Same ownership rules as layouts: a script is visible to and mutable by
// its owner only (foreign ids answer 404), names are unique per user
// (clash answers 409). The source is stored verbatim -- syntax and runtime
// validation is the Pine engine's job, surfaced in the editor, not the API's.

import { and, desc, eq, ne } from "drizzle-orm";
import { err, ok, type Result } from "super-result";

import type { ScriptView } from "../../shared/api-types.js";
import { epochSecondsNow, type Database } from "../db/client.js";
import { script, type ScriptRow } from "../db/schema.js";
import { HttpProblem } from "../errors.js";

const MAX_NAME_LENGTH = 60;
/** Corpus scripts run to ~200 KB; the cap leaves generous headroom. */
export const MAX_SCRIPT_SOURCE_LENGTH = 1_000_000;

function toView(row: ScriptRow): ScriptView {
  return {
    id: row.id,
    name: row.name,
    source: row.source,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function validate(name: string, source: string): HttpProblem | undefined {
  if (name.trim().length === 0 || name.length > MAX_NAME_LENGTH) {
    return new HttpProblem(
      400,
      "Invalid Script Name",
      `The script name must be 1 to ${MAX_NAME_LENGTH} characters.`,
    );
  }
  if (source.length === 0 || source.length > MAX_SCRIPT_SOURCE_LENGTH) {
    return new HttpProblem(
      400,
      "Invalid Script Source",
      `The script source must be 1 to ${MAX_SCRIPT_SOURCE_LENGTH} characters.`,
    );
  }
  return undefined;
}

export class ScriptService {
  private readonly _db: Database;

  constructor(db: Database) {
    this._db = db;
  }

  /** All of the user's scripts, most recently updated first. */
  async list(userId: number): Promise<ScriptView[]> {
    const rows = await this._db
      .select()
      .from(script)
      .where(eq(script.userId, userId))
      .orderBy(desc(script.updatedAt), desc(script.id));
    return rows.map(toView);
  }

  async create(
    userId: number,
    name: string,
    source: string,
  ): Promise<Result<ScriptView, HttpProblem>> {
    const invalid = validate(name, source);
    if (invalid) {
      return err(invalid);
    }
    const clash = await this._findByName(userId, name);
    if (clash) {
      return err(
        new HttpProblem(409, "Script Name Taken", "A script with this name already exists."),
      );
    }
    const now = epochSecondsNow();
    const inserted = await this._db
      .insert(script)
      .values({ userId, name, source, createdAt: now, updatedAt: now })
      .returning();
    const row = inserted[0];
    if (!row) {
      return err(new HttpProblem(500, "Script Not Saved", "The script could not be created."));
    }
    return ok(toView(row));
  }

  async update(
    userId: number,
    scriptId: number,
    name: string,
    source: string,
  ): Promise<Result<ScriptView, HttpProblem>> {
    const invalid = validate(name, source);
    if (invalid) {
      return err(invalid);
    }
    const existing = await this._findOwned(userId, scriptId);
    if (!existing) {
      return err(new HttpProblem(404, "Script Not Found", "No script with this id exists."));
    }
    const clash = await this._db
      .select({ id: script.id })
      .from(script)
      .where(and(eq(script.userId, userId), eq(script.name, name), ne(script.id, scriptId)))
      .limit(1);
    if (clash.length > 0) {
      return err(
        new HttpProblem(409, "Script Name Taken", "A script with this name already exists."),
      );
    }
    const now = epochSecondsNow();
    const updated = await this._db
      .update(script)
      .set({ name, source, updatedAt: now })
      .where(and(eq(script.id, scriptId), eq(script.userId, userId)))
      .returning();
    const row = updated[0];
    if (!row) {
      return err(new HttpProblem(404, "Script Not Found", "No script with this id exists."));
    }
    return ok(toView(row));
  }

  async remove(userId: number, scriptId: number): Promise<Result<void, HttpProblem>> {
    const deleted = await this._db
      .delete(script)
      .where(and(eq(script.id, scriptId), eq(script.userId, userId)))
      .returning({ id: script.id });
    if (deleted.length === 0) {
      return err(new HttpProblem(404, "Script Not Found", "No script with this id exists."));
    }
    return ok(undefined);
  }

  private async _findByName(userId: number, name: string): Promise<ScriptRow | undefined> {
    const rows = await this._db
      .select()
      .from(script)
      .where(and(eq(script.userId, userId), eq(script.name, name)))
      .limit(1);
    return rows[0];
  }

  private async _findOwned(userId: number, scriptId: number): Promise<ScriptRow | undefined> {
    const rows = await this._db
      .select()
      .from(script)
      .where(and(eq(script.id, scriptId), eq(script.userId, userId)))
      .limit(1);
    return rows[0];
  }
}
