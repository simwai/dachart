// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
//
// Repair for the three migrations that created tables carrying fk_*
// columns without FOREIGN KEY constraints (Community 1799020800000,
// ParamSets 1799193600000, DataSourceCredentials 1798934400000): SQLite
// cannot add a constraint to an existing table, so each affected table
// is rebuilt -- new table with the FK definitions, rows copied, old
// table dropped, new table renamed, indexes recreated exactly as the
// original migrations created them.
//
// Orphan rule: before ANY rebuild, every fk column is checked for
// values with no target row. If orphans exist the migration aborts
// with the counts per table/column and changes nothing -- orphaned
// rows are an operator decision, never silently deleted or repaired
// by a migration.
//
// Foreign-key enforcement during the rebuild: SQLite's documented
// rebuild procedure runs with PRAGMA foreign_keys=OFF, and this
// migration issues that pragma first. The pragma is a no-op inside a
// transaction, so the rebuild order is chosen to be safe either way:
// "publication" (the parent of the community child tables) is rebuilt
// FIRST, while its children still carry no FK constraints, and every
// child is rebuilt only after its parents exist in final form. After
// the rebuilds, PRAGMA foreign_key_check must return no rows or the
// migration aborts. Enforcement for the running server is switched on
// per connection in client.ts (prepareDatabase), not by this migration.
import type { MigrationInterface, QueryRunner } from 'typeorm'

interface ForeignKeySpec {
  readonly column: string
  readonly targetTable: string
}

interface RebuildSpec {
  readonly table: string
  readonly columnsDdl: string
  readonly columns: readonly string[]
  readonly foreignKeys: readonly ForeignKeySpec[]
  readonly indexes: readonly string[]
}

const USER_FK: ForeignKeySpec = { column: 'fk_user_id', targetTable: 'user' }
const SCRIPT_FK: ForeignKeySpec = { column: 'fk_script_id', targetTable: 'script' }
const PUBLICATION_FK: ForeignKeySpec = {
  column: 'fk_publication_id',
  targetTable: 'publication',
}

const SPECS: readonly RebuildSpec[] = [
  {
    table: 'publication',
    columnsDdl:
      `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
      `"fk_user_id" integer NOT NULL, ` +
      `"fk_script_id" integer NOT NULL, ` +
      `"title" text NOT NULL, ` +
      `"description" text NOT NULL, ` +
      `"kind" text, ` +
      `"source" text NOT NULL, ` +
      `"symbols" text NOT NULL, ` +
      `"licence_note" text NOT NULL, ` +
      `"original_author" text, ` +
      `"editors_pick" integer NOT NULL, ` +
      `"hidden" integer NOT NULL, ` +
      `"views" integer NOT NULL DEFAULT 0, ` +
      `"published_at" text NOT NULL, ` +
      `"updated_at" text NOT NULL`,
    columns: [
      'id',
      'fk_user_id',
      'fk_script_id',
      'title',
      'description',
      'kind',
      'source',
      'symbols',
      'licence_note',
      'original_author',
      'editors_pick',
      'hidden',
      'views',
      'published_at',
      'updated_at',
    ],
    foreignKeys: [USER_FK, SCRIPT_FK],
    indexes: [
      `CREATE INDEX "idx_publication_fk_user_id" ON "publication" ("fk_user_id")`,
      `CREATE UNIQUE INDEX "idx_publication_fk_script_id" ON "publication" ("fk_script_id")`,
    ],
  },
  {
    table: 'publication_version',
    columnsDdl:
      `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
      `"fk_publication_id" integer NOT NULL, ` +
      `"note" text NOT NULL, ` +
      `"created_at" text NOT NULL`,
    columns: ['id', 'fk_publication_id', 'note', 'created_at'],
    foreignKeys: [PUBLICATION_FK],
    indexes: [
      `CREATE INDEX "idx_publication_version_fk_publication_id" ON "publication_version" ("fk_publication_id")`,
    ],
  },
  {
    table: 'script_boost',
    columnsDdl:
      `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
      `"fk_publication_id" integer NOT NULL, ` +
      `"fk_user_id" integer NOT NULL, ` +
      `"created_at" text NOT NULL`,
    columns: ['id', 'fk_publication_id', 'fk_user_id', 'created_at'],
    foreignKeys: [PUBLICATION_FK, USER_FK],
    indexes: [
      `CREATE UNIQUE INDEX "idx_script_boost_fk_publication_id_fk_user_id" ON "script_boost" ("fk_publication_id", "fk_user_id")`,
      `CREATE INDEX "idx_script_boost_fk_publication_id" ON "script_boost" ("fk_publication_id")`,
    ],
  },
  {
    table: 'publication_comment',
    columnsDdl:
      `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
      `"fk_publication_id" integer NOT NULL, ` +
      `"fk_user_id" integer NOT NULL, ` +
      `"body" text NOT NULL, ` +
      `"created_at" text NOT NULL`,
    columns: ['id', 'fk_publication_id', 'fk_user_id', 'body', 'created_at'],
    foreignKeys: [PUBLICATION_FK, USER_FK],
    indexes: [
      `CREATE INDEX "idx_publication_comment_fk_publication_id" ON "publication_comment" ("fk_publication_id")`,
    ],
  },
  {
    table: 'community_report',
    columnsDdl:
      `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
      `"fk_publication_id" integer NOT NULL, ` +
      `"fk_user_id" integer NOT NULL, ` +
      `"reason" text NOT NULL, ` +
      `"created_at" text NOT NULL`,
    columns: ['id', 'fk_publication_id', 'fk_user_id', 'reason', 'created_at'],
    foreignKeys: [PUBLICATION_FK, USER_FK],
    indexes: [
      `CREATE INDEX "idx_community_report_fk_publication_id" ON "community_report" ("fk_publication_id")`,
    ],
  },
  {
    table: 'symbol_follow',
    columnsDdl:
      `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
      `"fk_user_id" integer NOT NULL, ` +
      `"symbol_id" text NOT NULL, ` +
      `"created_at" text NOT NULL`,
    columns: ['id', 'fk_user_id', 'symbol_id', 'created_at'],
    foreignKeys: [USER_FK],
    indexes: [
      `CREATE INDEX "idx_symbol_follow_fk_user_id" ON "symbol_follow" ("fk_user_id")`,
      `CREATE UNIQUE INDEX "idx_symbol_follow_fk_user_id_symbol_id" ON "symbol_follow" ("fk_user_id", "symbol_id")`,
    ],
  },
  {
    table: 'param_set',
    columnsDdl:
      `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
      `"fk_user_id" integer NOT NULL, ` +
      `"script_key" text NOT NULL, ` +
      `"script_title" text NOT NULL, ` +
      `"kind" text NOT NULL, ` +
      `"name" text, ` +
      `"run_key" text, ` +
      `"run_type" text, ` +
      `"symbol" text NOT NULL, ` +
      `"timeframe" text NOT NULL, ` +
      `"score_kind" text NOT NULL, ` +
      `"score" real, ` +
      `"closed_trades" integer, ` +
      `"inputs" text NOT NULL, ` +
      `"run_at_ms" integer NOT NULL, ` +
      `"created_at" text NOT NULL, ` +
      `"updated_at" text NOT NULL`,
    columns: [
      'id',
      'fk_user_id',
      'script_key',
      'script_title',
      'kind',
      'name',
      'run_key',
      'run_type',
      'symbol',
      'timeframe',
      'score_kind',
      'score',
      'closed_trades',
      'inputs',
      'run_at_ms',
      'created_at',
      'updated_at',
    ],
    foreignKeys: [USER_FK],
    indexes: [
      `CREATE INDEX "idx_param_set_fk_user_id_script_key" ON "param_set" ("fk_user_id", "script_key")`,
      `CREATE UNIQUE INDEX "idx_param_set_fk_user_id_run_key" ON "param_set" ("fk_user_id", "run_key")`,
    ],
  },
  {
    table: 'data_source_credential',
    columnsDdl:
      `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
      `"fk_user_id" integer NOT NULL, ` +
      `"source" text NOT NULL, ` +
      `"environment" text NOT NULL, ` +
      `"secret_ciphertext" text NOT NULL, ` +
      `"secret_hint" text NOT NULL, ` +
      `"created_at" text NOT NULL, ` +
      `"updated_at" text NOT NULL`,
    columns: [
      'id',
      'fk_user_id',
      'source',
      'environment',
      'secret_ciphertext',
      'secret_hint',
      'created_at',
      'updated_at',
    ],
    foreignKeys: [USER_FK],
    indexes: [
      `CREATE INDEX "idx_data_source_credential_fk_user_id" ON "data_source_credential" ("fk_user_id")`,
      `CREATE UNIQUE INDEX "idx_data_source_credential_user_source" ON "data_source_credential" ("fk_user_id", "source")`,
    ],
  },
]

async function assertNoOrphans(queryRunner: QueryRunner): Promise<void> {
  const problems: string[] = []
  for (const spec of SPECS) {
    for (const fk of spec.foreignKeys) {
      const rows = (await queryRunner.query(
        `SELECT COUNT(*) AS "n" FROM "${spec.table}" ` +
          `WHERE "${fk.column}" NOT IN (SELECT "id" FROM "${fk.targetTable}")`,
      )) as readonly { n: number }[]
      const count = rows[0]?.n ?? 0
      if (count > 0) {
        problems.push(`${spec.table}.${fk.column}: ${count} orphaned row(s)`)
      }
    }
  }
  if (problems.length > 0) {
    throw new Error(
      'ForeignKeyRepair aborted: orphaned rows would violate the new foreign keys -- ' +
        problems.join('; ') +
        '. Nothing was changed; resolve the orphaned rows and run the migration again.',
    )
  }
}

async function rebuildTable(
  queryRunner: QueryRunner,
  spec: RebuildSpec,
  withForeignKeys: boolean,
): Promise<void> {
  const tempTable = `fk_repair_${spec.table}`
  const fkDdl = withForeignKeys
    ? spec.foreignKeys
        .map(
          (fk) =>
            `, FOREIGN KEY ("${fk.column}") REFERENCES "${fk.targetTable}" ("id") ` +
            `ON UPDATE NO ACTION ON DELETE NO ACTION`,
        )
        .join('')
    : ''
  const columnList = spec.columns.map((column) => `"${column}"`).join(', ')
  await queryRunner.query(`CREATE TABLE "${tempTable}" (${spec.columnsDdl}${fkDdl})`)
  await queryRunner.query(
    `INSERT INTO "${tempTable}" (${columnList}) SELECT ${columnList} FROM "${spec.table}"`,
  )
  await queryRunner.query(`DROP TABLE "${spec.table}"`)
  await queryRunner.query(`ALTER TABLE "${tempTable}" RENAME TO "${spec.table}"`)
  for (const index of spec.indexes) {
    await queryRunner.query(index)
  }
}

export class ForeignKeyRepair1799280000000 implements MigrationInterface {
  name = 'ForeignKeyRepair1799280000000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await assertNoOrphans(queryRunner)
    await queryRunner.query(`PRAGMA foreign_keys=OFF`)
    for (const spec of SPECS) {
      await rebuildTable(queryRunner, spec, true)
    }
    const violations = (await queryRunner.query(`PRAGMA foreign_key_check`)) as readonly unknown[]
    if (violations.length > 0) {
      throw new Error(
        `ForeignKeyRepair aborted: PRAGMA foreign_key_check reports ${violations.length} violation(s) after the rebuild.`,
      )
    }
    await queryRunner.query(`PRAGMA foreign_keys=ON`)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`PRAGMA foreign_keys=OFF`)
    for (const spec of SPECS) {
      await rebuildTable(queryRunner, spec, false)
    }
    await queryRunner.query(`PRAGMA foreign_keys=ON`)
  }
}
