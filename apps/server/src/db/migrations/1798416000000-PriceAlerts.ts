// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
import type { MigrationInterface, QueryRunner } from "typeorm"

export class PriceAlerts1798416000000 implements MigrationInterface {
  name = "PriceAlerts1798416000000"

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "price_alert" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"symbol_id" text NOT NULL, ` +
        `"timeframe" text NOT NULL, ` +
        `"condition" text NOT NULL, ` +
        `"level" real NOT NULL, ` +
        `"is_active" boolean NOT NULL DEFAULT (0), ` +
        `"created_at" text NOT NULL, ` +
        `"updated_at" text NOT NULL, ` +
        `"last_triggered_at" text, ` +
        `FOREIGN KEY ("fk_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_price_alert_fk_user_id" ON "price_alert" ("fk_user_id")`,
    )
    await queryRunner.query(
      `CREATE TABLE "alert_trigger" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_alert_id" integer NOT NULL, ` +
        `"triggered_at" text NOT NULL, ` +
        `"price" real NOT NULL, ` +
        `FOREIGN KEY ("fk_alert_id") REFERENCES "price_alert" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_alert_trigger_fk_alert_id" ON "alert_trigger" ("fk_alert_id")`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "idx_alert_trigger_fk_alert_id"`)
    await queryRunner.query(`DROP TABLE "alert_trigger"`)
    await queryRunner.query(`DROP INDEX "idx_price_alert_fk_user_id"`)
    await queryRunner.query(`DROP TABLE "price_alert"`)
  }
}
