// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
import type { MigrationInterface, QueryRunner } from 'typeorm'

export class ParamSets1799193600000 implements MigrationInterface {
  name = 'ParamSets1799193600000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "param_set" (` +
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
        `"updated_at" text NOT NULL)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_param_set_fk_user_id_script_key" ON "param_set" ("fk_user_id", "script_key")`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_param_set_fk_user_id_run_key" ON "param_set" ("fk_user_id", "run_key")`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "idx_param_set_fk_user_id_run_key"`)
    await queryRunner.query(`DROP INDEX "idx_param_set_fk_user_id_script_key"`)
    await queryRunner.query(`DROP TABLE "param_set"`)
  }
}
