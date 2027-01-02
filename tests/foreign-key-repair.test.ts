// Regression test for the FK repair (migration 1799280000000): the
// community, param-set and data-source-credential migrations created
// their tables without FOREIGN KEY constraints, and client.ts never
// enabled PRAGMA foreign_keys, so orphaned fk values were accepted
// silently. Without the repair migration and the pragma wiring, the
// inserts below succeed and this test fails.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import {
  createDatabase,
  DataSource,
  epochSecondsNow,
  migrateDatabase,
} from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { ParamSetEntity } from '../apps/server/src/db/param-set-entity.js'
import { PublicationEntity } from '../apps/server/src/db/publication-entity.js'
import { UserEntity } from '../apps/server/src/db/user-entity.js'
import { InitialSchema1797984000000 } from '../apps/server/src/db/migrations/1797984000000-InitialSchema.js'
import { RefreshSession1798070400000 } from '../apps/server/src/db/migrations/1798070400000-RefreshSession.js'
import { McpIntegration1798156800000 } from '../apps/server/src/db/migrations/1798156800000-McpIntegration.js'
import { ResultUniverse1798243200000 } from '../apps/server/src/db/migrations/1798243200000-ResultUniverse.js'
import { FundingRate1798329600000 } from '../apps/server/src/db/migrations/1798329600000-FundingRate.js'
import { PriceAlerts1798416000000 } from '../apps/server/src/db/migrations/1798416000000-PriceAlerts.js'
import { LayoutShares1798502400000 } from '../apps/server/src/db/migrations/1798502400000-LayoutShares.js'
import { AuthFeedback1798588800000 } from '../apps/server/src/db/migrations/1798588800000-AuthFeedback.js'
import { ScriptAlerts1798675200000 } from '../apps/server/src/db/migrations/1798675200000-ScriptAlerts.js'
import { RoadmapVotes1798761600000 } from '../apps/server/src/db/migrations/1798761600000-RoadmapVotes.js'
import { ScriptKind1798848000000 } from '../apps/server/src/db/migrations/1798848000000-ScriptKind.js'
import { DataSourceCredentials1798934400000 } from '../apps/server/src/db/migrations/1798934400000-DataSourceCredentials.js'
import { Community1799020800000 } from '../apps/server/src/db/migrations/1799020800000-Community.js'
import { PublicationViews1799107200000 } from '../apps/server/src/db/migrations/1799107200000-PublicationViews.js'
import { ParamSets1799193600000 } from '../apps/server/src/db/migrations/1799193600000-ParamSets.js'
import { ForeignKeyRepair1799280000000 } from '../apps/server/src/db/migrations/1799280000000-ForeignKeyRepair.js'

const MIGRATIONS_BEFORE_REPAIR = [
  InitialSchema1797984000000,
  RefreshSession1798070400000,
  McpIntegration1798156800000,
  ResultUniverse1798243200000,
  FundingRate1798329600000,
  PriceAlerts1798416000000,
  LayoutShares1798502400000,
  AuthFeedback1798588800000,
  ScriptAlerts1798675200000,
  RoadmapVotes1798761600000,
  ScriptKind1798848000000,
  DataSourceCredentials1798934400000,
  Community1799020800000,
  PublicationViews1799107200000,
  ParamSets1799193600000,
]

let db: Database
let userId = 0

describe('foreign key repair', () => {
  it('builds a fresh database from all migrations with enforcement on', async () => {
    db = createDatabase(':memory:')
    await migrateDatabase(db)
    const pragmaRows = (await db.query(`PRAGMA foreign_keys`)) as readonly {
      foreign_keys: number
    }[]
    expect(pragmaRows[0]?.foreign_keys).toBe(1)
    const now = epochSecondsNow()
    const user = await db
      .getRepository(UserEntity)
      .save({ email: 'fk@example.com', passwordHash: 'x', createdAt: now, updatedAt: now })
    userId = user.id
    expect(userId).toBeGreaterThan(0)
  })

  it('rejects a param_set whose fk_user_id has no user row', async () => {
    const now = epochSecondsNow()
    await expect(
      db.getRepository(ParamSetEntity).save({
        userId: 999_999,
        scriptKey: 'a'.repeat(64),
        scriptTitle: 'Orphan',
        kind: 'run',
        name: null,
        runKey: 'orphan@1',
        runType: 'optimisation',
        symbol: 'BTCUSDT',
        timeframe: '1h',
        scoreKind: 'stern',
        score: 1,
        closedTrades: 40,
        inputs: '{}',
        runAtMs: 1,
        createdAt: now,
        updatedAt: now,
      }),
    ).rejects.toThrow(/FOREIGN KEY/i)
  })

  it('rejects a publication whose fk_user_id has no user row', async () => {
    const now = epochSecondsNow()
    await expect(
      db.getRepository(PublicationEntity).save({
        userId: 999_999,
        scriptId: 999_999,
        title: 'Orphan',
        description: 'orphan',
        kind: null,
        source: '// source',
        symbols: 'BTCUSDT',
        licenceNote: 'MIT',
        originalAuthor: null,
        editorsPick: 0,
        hidden: 0,
        views: 0,
        publishedAt: now,
        updatedAt: now,
      }),
    ).rejects.toThrow(/FOREIGN KEY/i)
  })

  it('still accepts rows whose foreign keys resolve', async () => {
    const now = epochSecondsNow()
    const row = await db.getRepository(ParamSetEntity).save({
      userId,
      scriptKey: 'b'.repeat(64),
      scriptTitle: 'Valid',
      kind: 'run',
      name: null,
      runKey: 'valid@1',
      runType: 'optimisation',
      symbol: 'BTCUSDT',
      timeframe: '1h',
      scoreKind: 'stern',
      score: 1,
      closedTrades: 40,
      inputs: '{}',
      runAtMs: 1,
      createdAt: now,
      updatedAt: now,
    })
    expect(row.id).toBeGreaterThan(0)
  })

  it('aborts the repair on orphaned rows and changes nothing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dachart-fk-repair-'))
    const file = join(dir, 'test.db')
    try {
      const before = new DataSource({
        type: 'better-sqlite3',
        database: file,
        entities: [],
        migrations: MIGRATIONS_BEFORE_REPAIR,
        migrationsRun: true,
        synchronize: false,
      })
      await before.initialize()
      const now = epochSecondsNow()
      await before.query(
        `INSERT INTO "param_set" ("fk_user_id", "script_key", "script_title", "kind", "name", "run_key", "run_type", "symbol", "timeframe", "score_kind", "score", "closed_trades", "inputs", "run_at_ms", "created_at", "updated_at") VALUES (424242, 'k', 't', 'run', NULL, 'r@1', 'optimisation', 'BTCUSDT', '1h', 'stern', 1, 40, '{}', 1, '${now}', '${now}')`,
      )
      await before.destroy()

      const withRepair = new DataSource({
        type: 'better-sqlite3',
        database: file,
        entities: [],
        migrations: [...MIGRATIONS_BEFORE_REPAIR, ForeignKeyRepair1799280000000],
        migrationsRun: true,
        synchronize: false,
      })
      await expect(withRepair.initialize()).rejects.toThrow(/orphaned/i)
      if (withRepair.isInitialized) {
        await withRepair.destroy()
      }

      // Nothing was rebuilt or deleted: the orphan row is still there
      // and the table still has no FK constraint.
      const check = new DataSource({
        type: 'better-sqlite3',
        database: file,
        entities: [],
        synchronize: false,
      })
      await check.initialize()
      const rows = (await check.query(
        `SELECT COUNT(*) AS "n" FROM "param_set" WHERE "fk_user_id" = 424242`,
      )) as readonly { n: number }[]
      expect(rows[0]?.n).toBe(1)
      const ddl = (await check.query(
        `SELECT "sql" FROM "sqlite_master" WHERE "type" = 'table' AND "name" = 'param_set'`,
      )) as readonly { sql: string }[]
      expect(ddl[0]?.sql ?? '').not.toMatch(/FOREIGN KEY/i)
      await check.destroy()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

afterAll(async () => {
  if (db?.isInitialized) {
    await db.destroy()
  }
})
