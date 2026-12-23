// Persistence evidence for the Phase 5 drawing service: real migrations
// on an in-memory libsql database, real service code, two users to prove
// per-user isolation (a layout's drawings are never visible to, or mutable
// by, another account).

import { fileURLToPath } from "node:url";

import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeAll, describe, expect, it } from "vitest";

import type { DrawingSet } from "../src/shared/drawing.js";
import { defaultLayoutState } from "../src/shared/layout.js";
import { createDatabase, epochSecondsNow, type Database } from "../src/server/db/client.js";
import { user } from "../src/server/db/schema.js";
import { DrawingService } from "../src/server/workspace/drawing-service.js";
import { LayoutService } from "../src/server/workspace/layout-service.js";

let db: Database;
let layouts: LayoutService;
let drawings: DrawingService;
let userA = 0;
let userB = 0;
let layoutId = 0;

const FIRST_SET: DrawingSet = {
  drawings: [
    {
      id: "drawing-1",
      paneIndex: 0,
      kind: "trendline",
      anchors: [
        { timeMs: 1_700_000_000_000, price: 42_000.5 },
        { timeMs: 1_700_003_600_000, price: 43_250.25 },
      ],
      color: "#9a8ac6",
    },
    {
      id: "drawing-2",
      paneIndex: 0,
      kind: "fib",
      anchors: [
        { timeMs: 1_700_007_200_000, price: 41_000 },
        { timeMs: 1_700_010_800_000, price: 44_000 },
      ],
      color: "#ff8800",
    },
  ],
};

const SECOND_SET: DrawingSet = {
  drawings: [
    {
      id: "drawing-3",
      paneIndex: 0,
      kind: "ray",
      anchors: [
        { timeMs: 1_700_014_400_000, price: 45_000 },
        { timeMs: 1_700_018_000_000, price: 45_500 },
      ],
      color: "#00ccff",
    },
  ],
};

beforeAll(async () => {
  db = createDatabase(":memory:");
  const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));
  await migrate(db, { migrationsFolder });
  layouts = new LayoutService(db);
  drawings = new DrawingService(db);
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
  const created = await layouts.create(userA, "Main", defaultLayoutState());
  if (!created.ok) {
    throw new Error("layout setup failed");
  }
  layoutId = created.value.id;
});

describe("DrawingService", () => {
  it("returns an empty set for a layout with no drawings yet", async () => {
    const result = await drawings.get(userA, layoutId);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual({ layoutId, drawings: [] });
    }
  });

  it("replaces and reads back drawings with round-trip fidelity", async () => {
    const replaced = await drawings.replace(userA, layoutId, FIRST_SET);
    expect(replaced.ok).toBe(true);
    if (replaced.ok) {
      expect(replaced.value).toEqual({ layoutId, drawings: FIRST_SET.drawings });
    }

    const fetched = await drawings.get(userA, layoutId);
    expect(fetched.ok).toBe(true);
    if (fetched.ok) {
      expect(fetched.value).toEqual({ layoutId, drawings: FIRST_SET.drawings });
      expect(fetched.value.drawings).toEqual(FIRST_SET.drawings);
    }
  });

  it("overwrites the stored set on a second replace", async () => {
    const replaced = await drawings.replace(userA, layoutId, SECOND_SET);
    expect(replaced.ok).toBe(true);

    const fetched = await drawings.get(userA, layoutId);
    expect(fetched.ok).toBe(true);
    if (fetched.ok) {
      expect(fetched.value).toEqual({ layoutId, drawings: SECOND_SET.drawings });
    }
  });

  it("answers 404 for a foreign user's get and replace, leaving the set untouched", async () => {
    const foreignGet = await drawings.get(userB, layoutId);
    expect(foreignGet.ok).toBe(false);
    if (!foreignGet.ok) {
      expect(foreignGet.error.status).toBe(404);
    }

    const foreignReplace = await drawings.replace(userB, layoutId, FIRST_SET);
    expect(foreignReplace.ok).toBe(false);
    if (!foreignReplace.ok) {
      expect(foreignReplace.error.status).toBe(404);
    }

    const after = await drawings.get(userA, layoutId);
    expect(after.ok).toBe(true);
    if (after.ok) {
      expect(after.value.drawings).toEqual(SECOND_SET.drawings);
    }
  });

  it("answers 404 for a nonexistent layout", async () => {
    const missing = await drawings.get(userA, 999_999);
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error.status).toBe(404);
    }

    const missingReplace = await drawings.replace(userA, 999_999, FIRST_SET);
    expect(missingReplace.ok).toBe(false);
    if (!missingReplace.ok) {
      expect(missingReplace.error.status).toBe(404);
    }
  });
});
