// Initial schema: the full current database shape in one migration.
// Migrations are forward-only and never edited after being applied
// (STACK-database). This migration is the schema of record: it creates the
// foreign key constraints the entities only describe (see entities.ts).
// Column and index names follow the house rules: foreign key columns are
// fk_[table]_id, indexes are idx_[table]_[columns], timestamps are TEXT
// holding Unix epoch seconds.

import type { MigrationInterface, QueryRunner } from "typeorm"

export class InitialSchema1797984000000 implements MigrationInterface {
  name = "InitialSchema1797984000000"

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "user" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"email" text NOT NULL, ` +
        `"password_hash" text NOT NULL, ` +
        `"created_at" text NOT NULL, ` +
        `"updated_at" text NOT NULL)`,
    )
    await queryRunner.query(`CREATE UNIQUE INDEX "idx_user_email" ON "user" ("email")`)
    await queryRunner.query(
      `CREATE TABLE "candle" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"symbol_id" text NOT NULL, ` +
        `"timeframe" text NOT NULL, ` +
        `"source" text NOT NULL, ` +
        `"time_ms" integer NOT NULL, ` +
        `"open" real NOT NULL, ` +
        `"high" real NOT NULL, ` +
        `"low" real NOT NULL, ` +
        `"close" real NOT NULL, ` +
        `"volume" real NOT NULL, ` +
        `"created_at" text NOT NULL)`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_candle_symbol_id_timeframe_source_time_ms" ` +
        `ON "candle" ("symbol_id", "timeframe", "source", "time_ms")`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_candle_symbol_id_timeframe_time_ms" ` +
        `ON "candle" ("symbol_id", "timeframe", "time_ms")`,
    )
    await queryRunner.query(
      `CREATE TABLE "layout" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"name" text NOT NULL, ` +
        `"state" text NOT NULL, ` +
        `"created_at" text NOT NULL, ` +
        `"updated_at" text NOT NULL, ` +
        `FOREIGN KEY ("fk_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(`CREATE INDEX "idx_layout_fk_user_id" ON "layout" ("fk_user_id")`)
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_layout_fk_user_id_name" ON "layout" ("fk_user_id", "name")`,
    )
    await queryRunner.query(
      `CREATE TABLE "script" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"name" text NOT NULL, ` +
        `"source" text NOT NULL, ` +
        `"created_at" text NOT NULL, ` +
        `"updated_at" text NOT NULL, ` +
        `FOREIGN KEY ("fk_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(`CREATE INDEX "idx_script_fk_user_id" ON "script" ("fk_user_id")`)
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_script_fk_user_id_name" ON "script" ("fk_user_id", "name")`,
    )
    await queryRunner.query(
      `CREATE TABLE "watchlist_item" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"symbol_id" text NOT NULL, ` +
        `"source" text NOT NULL, ` +
        `"created_at" text NOT NULL, ` +
        `FOREIGN KEY ("fk_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_watchlist_item_fk_user_id" ON "watchlist_item" ("fk_user_id")`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_watchlist_item_fk_user_id_symbol_id_source" ` +
        `ON "watchlist_item" ("fk_user_id", "symbol_id", "source")`,
    )
    await queryRunner.query(
      `CREATE TABLE "drawing" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"fk_layout_id" integer NOT NULL, ` +
        `"state" text NOT NULL, ` +
        `"created_at" text NOT NULL, ` +
        `"updated_at" text NOT NULL, ` +
        `FOREIGN KEY ("fk_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION, ` +
        `FOREIGN KEY ("fk_layout_id") REFERENCES "layout" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(`CREATE INDEX "idx_drawing_fk_user_id" ON "drawing" ("fk_user_id")`)
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_drawing_fk_layout_id" ON "drawing" ("fk_layout_id")`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "drawing"`)
    await queryRunner.query(`DROP TABLE "watchlist_item"`)
    await queryRunner.query(`DROP TABLE "script"`)
    await queryRunner.query(`DROP TABLE "layout"`)
    await queryRunner.query(`DROP TABLE "candle"`)
    await queryRunner.query(`DROP TABLE "user"`)
  }
}
