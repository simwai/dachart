// Persistence evidence for the Phase 3 script service: real migrations on
// an in-memory libsql database, real service code, two users to prove
// per-user isolation (a script is never visible to, or mutable by,
// another account) -- the same pattern as the workspace services test.

import { fileURLToPath } from "node:url";

import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeAll, describe, expect, it } from "vitest";

import { createDatabase, epochSecondsNow, type Database } from "../src/server/db/client.js";
import { user } from "../src/server/db/schema.js";
import type { PageRequest } from "../src/server/workspace/pagination.js";
import { ScriptService } from "../src/server/workspace/script-service.js";

/** The first page at the API's default size. */
const FIRST_PAGE: PageRequest = { cursor: undefined, limit: 50 };

async function scriptItems(userId: number) {
  return (await scripts.list(userId, FIRST_PAGE)).items;
}

let db: Database;
let scripts: ScriptService;
let userA = 0;
let userB = 0;

const SOURCE_A = '//@version=5\nindicator("A")\nplot(close)\n';
const SOURCE_B = '//@version=5\nindicator("B")\nplot(open)\n';

beforeAll(async () => {
  db = createDatabase(":memory:");
  const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));
  await migrate(db, { migrationsFolder });
  scripts = new ScriptService(db);
  const now = epochSecondsNow();
  const inserted = await db
    .insert(user)
    .values([
      { email: "a@example.com", passwordHash: "x", createdAt: now, updatedAt: now },
      { email: "b@example.com", passwordHash: "x", createdAt: now, updatedAt: now },
    ])
    .returning({ id: user.id });
  userA = inserted[0]?.id ?? 0;
  userB = inserted[1]?.id ?? 0;
});

describe("ScriptService", () => {
  it("creates, lists, updates and removes a script for its owner only", async () => {
    const created = await scripts.create(userA, "EMA Study", SOURCE_A);
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    const id = created.value.id;
    expect(created.value.source).toBe(SOURCE_A);

    expect(await scriptItems(userA)).toHaveLength(1);
    expect(await scriptItems(userB)).toHaveLength(0);

    const duplicate = await scripts.create(userA, "EMA Study", SOURCE_B);
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) {
      expect(duplicate.error.status).toBe(409);
    }

    // The same name is a separate, legal script for the other user.
    const other = await scripts.create(userB, "EMA Study", SOURCE_B);
    expect(other.ok).toBe(true);

    const updated = await scripts.update(userA, id, "EMA Study v2", SOURCE_B);
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.value.source).toBe(SOURCE_B);
      expect(updated.value.name).toBe("EMA Study v2");
    }

    const foreign = await scripts.update(userB, id, "Hijack", SOURCE_A);
    expect(foreign.ok).toBe(false);
    if (!foreign.ok) {
      expect(foreign.error.status).toBe(404);
    }
    const after = await scriptItems(userA);
    expect(after[0]?.source).toBe(SOURCE_B);

    const foreignRemove = await scripts.remove(userB, id);
    expect(foreignRemove.ok).toBe(false);
    const removed = await scripts.remove(userA, id);
    expect(removed.ok).toBe(true);
    expect(await scriptItems(userA)).toHaveLength(0);
    const again = await scripts.remove(userA, id);
    expect(again.ok).toBe(false);
  });

  it("rejects empty names and empty sources with 400", async () => {
    const badName = await scripts.create(userA, "   ", SOURCE_A);
    expect(badName.ok).toBe(false);
    if (!badName.ok) {
      expect(badName.error.status).toBe(400);
    }
    const badSource = await scripts.create(userA, "Fine", "");
    expect(badSource.ok).toBe(false);
    if (!badSource.ok) {
      expect(badSource.error.status).toBe(400);
    }
  });
});
