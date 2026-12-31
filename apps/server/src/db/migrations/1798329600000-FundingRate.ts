// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
import type { MigrationInterface, QueryRunner } from 'typeorm'

export class FundingRate1798329600000 implements MigrationInterface {
  name = 'FundingRate1798329600000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "funding_rate" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"symbol_id" text NOT NULL, ` +
        `"source" text NOT NULL, ` +
        `"time_ms" integer NOT NULL, ` +
        `"rate" real NOT NULL, ` +
        `"created_at" text NOT NULL)`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_funding_rate_symbol_id_source_time_ms" ` +
        `ON "funding_rate" ("symbol_id", "source", "time_ms")`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_funding_rate_symbol_id_time_ms" ` +
        `ON "funding_rate" ("symbol_id", "time_ms")`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "idx_funding_rate_symbol_id_time_ms"`)
    await queryRunner.query(`DROP INDEX "idx_funding_rate_symbol_id_source_time_ms"`)
    await queryRunner.query(`DROP TABLE "funding_rate"`)
  }
}
