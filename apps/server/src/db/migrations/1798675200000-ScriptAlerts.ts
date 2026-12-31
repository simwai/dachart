// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
import type { MigrationInterface, QueryRunner } from 'typeorm'

export class ScriptAlerts1798675200000 implements MigrationInterface {
  name = 'ScriptAlerts1798675200000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "script_alert" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"fk_script_id" integer NOT NULL, ` +
        `"symbol_id" text NOT NULL, ` +
        `"timeframe" text NOT NULL, ` +
        `"condition_title" text NOT NULL, ` +
        `"is_active" boolean NOT NULL DEFAULT (0), ` +
        `"last_evaluated_bar_ms" integer, ` +
        `"created_at" text NOT NULL, ` +
        `"updated_at" text NOT NULL, ` +
        `"last_triggered_at" text, ` +
        `FOREIGN KEY ("fk_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION, ` +
        `FOREIGN KEY ("fk_script_id") REFERENCES "script" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_script_alert_fk_user_id" ON "script_alert" ("fk_user_id")`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_script_alert_fk_script_id" ON "script_alert" ("fk_script_id")`,
    )
    await queryRunner.query(
      `CREATE TABLE "script_alert_trigger" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_script_alert_id" integer NOT NULL, ` +
        `"bar_time_ms" integer NOT NULL, ` +
        `"title" text NOT NULL, ` +
        `"message" text NOT NULL, ` +
        `"price" real NOT NULL, ` +
        `"triggered_at" text NOT NULL, ` +
        `FOREIGN KEY ("fk_script_alert_id") REFERENCES "script_alert" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_script_alert_trigger_fk_script_alert_id" ON "script_alert_trigger" ("fk_script_alert_id")`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "idx_script_alert_trigger_fk_script_alert_id"`)
    await queryRunner.query(`DROP TABLE "script_alert_trigger"`)
    await queryRunner.query(`DROP INDEX "idx_script_alert_fk_script_id"`)
    await queryRunner.query(`DROP INDEX "idx_script_alert_fk_user_id"`)
    await queryRunner.query(`DROP TABLE "script_alert"`)
  }
}
