// Persistence evidence for the Phase 2 workspace services: real migrations
// on an in-memory libsql database, real service code, two users to prove
// per-user isolation (a layout or watchlist entry is never visible to, or
// mutable by, another account).

import { fileURLToPath } from "node:url";

import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeAll, describe, expect, it } from "vitest";

import { defaultLayoutState, type LayoutState } from "../src/shared/layout.js";
import { createDatabase, epochSecondsNow, type Database } from "../src/server/db/client.js";
import { user } from "../src/server/db/schema.js";
import { LayoutService } from "../src/server/workspace/layout-service.js";
import { WatchlistService } from "../src/server/workspace/watchlist-service.js";

let db: Database;
let layouts: LayoutService;
let watchlist: WatchlistService;
let userA = 0;
let userB = 0;

const OTHER_STATE: LayoutState = {
  panes: [{ symbolId: "ETHUSDT", source: "bybit", timeframe: "4h", chartType: "heikin-ashi" }],
};

beforeAll(async () => {
  db = createDatabase(":memory:");
  const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));
  await migrate(db, { migrationsFolder });
  layouts = new LayoutService(db);
  watchlist = new WatchlistService(db);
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

describe("LayoutService", () => {
  it("creates, lists, updates and removes a layout for its owner only", async () => {
    // Create
    const created = await layouts.create(userA, "Main", defaultLayoutState());
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    const id = created.value.id;
    expect(created.value.state).toEqual(defaultLayoutState());

    // List: owner sees it, the other user does not
    expect(await layouts.list(userA)).toHaveLength(1);
    expect(await layouts.list(userB)).toHaveLength(0);

    // Duplicate name for the same user is a conflict
    const duplicate = await layouts.create(userA, "Main", defaultLayoutState());
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) {
      expect(duplicate.error.status).toBe(409);
    }

    // Update by the owner replaces the state in full
    const updated = await layouts.update(userA, id, "Main", OTHER_STATE);
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.value.state).toEqual(OTHER_STATE);
    }

    // Update by another user is a 404, and the state stays untouched
    const foreign = await layouts.update(userB, id, "Main", defaultLayoutState());
    expect(foreign.ok).toBe(false);
    if (!foreign.ok) {
      expect(foreign.error.status).toBe(404);
    }
    const after = await layouts.list(userA);
    expect(after[0]?.state).toEqual(OTHER_STATE);

    // Remove: foreign remove 404s, owner remove works, second remove 404s
    const foreignRemove = await layouts.remove(userB, id);
    expect(foreignRemove.ok).toBe(false);
    const removed = await layouts.remove(userA, id);
    expect(removed.ok).toBe(true);
    expect(await layouts.list(userA)).toHaveLength(0);
    const again = await layouts.remove(userA, id);
    expect(again.ok).toBe(false);
  });
});

describe("WatchlistService", () => {
  it("adds, lists and removes entries per user, rejecting duplicates", async () => {
    const added = await watchlist.add(userA, { symbolId: "ETHUSDT", source: "bybit" });
    expect(added.ok).toBe(true);
    if (!added.ok) {
      return;
    }
    const id = added.value.id;

    const duplicate = await watchlist.add(userA, { symbolId: "ETHUSDT", source: "bybit" });
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) {
      expect(duplicate.error.status).toBe(409);
    }

    // The same symbol is a separate, legal entry for the other user
    const other = await watchlist.add(userB, { symbolId: "ETHUSDT", source: "bybit" });
    expect(other.ok).toBe(true);

    expect(await watchlist.list(userA)).toHaveLength(1);
    expect(await watchlist.list(userB)).toHaveLength(1);

    const foreignRemove = await watchlist.remove(userB, id);
    expect(foreignRemove.ok).toBe(false);
    const removed = await watchlist.remove(userA, id);
    expect(removed.ok).toBe(true);
    expect(await watchlist.list(userA)).toHaveLength(0);
  });
});
