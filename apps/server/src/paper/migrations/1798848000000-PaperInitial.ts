// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
import type { MigrationInterface, QueryRunner } from "typeorm"

export class PaperInitial1798848000000 implements MigrationInterface {
  name = "PaperInitial1798848000000"

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "paper_instance" (` +
        `"id" text PRIMARY KEY NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"name" text NOT NULL, ` +
        `"fk_script_id" integer NOT NULL, ` +
        `"source_snapshot" text NOT NULL, ` +
        `"source" text NOT NULL, ` +
        `"symbol_id" text NOT NULL, ` +
        `"timeframe" text NOT NULL, ` +
        `"inputs" text NOT NULL, ` +
        `"properties" text NOT NULL, ` +
        `"adapter_kind" text NOT NULL, ` +
        `"status" text NOT NULL, ` +
        `"capital" real NOT NULL, ` +
        `"currency" text NOT NULL, ` +
        `"cash" real NOT NULL, ` +
        `"position_json" text, ` +
        `"strategy_position_json" text, ` +
        `"funding_incomplete" boolean NOT NULL DEFAULT (0), ` +
        `"last_evaluated_bar_ms" integer, ` +
        `"started_bar_ms" integer, ` +
        `"warmup_bars" integer NOT NULL, ` +
        `"last_error" text, ` +
        `"last_evaluated_at" text, ` +
        `"created_at" text NOT NULL, ` +
        `"started_at" text, ` +
        `"stopped_at" text, ` +
        `"updated_at" text NOT NULL)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_paper_instance_fk_user_id" ON "paper_instance" ("fk_user_id")`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_paper_instance_status" ON "paper_instance" ("status")`,
    )
    await queryRunner.query(
      `CREATE TABLE "paper_trade" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_paper_instance_id" text NOT NULL, ` +
        `"engine_trade_id" text NOT NULL, ` +
        `"intent_id" text NOT NULL, ` +
        `"direction" text NOT NULL, ` +
        `"entry_time_ms" integer NOT NULL, ` +
        `"exit_time_ms" integer NOT NULL, ` +
        `"entry_price" real NOT NULL, ` +
        `"exit_price" real NOT NULL, ` +
        `"qty" real NOT NULL, ` +
        `"pnl" real NOT NULL, ` +
        `"fee_total" real, ` +
        `"funding_total" real, ` +
        `"created_at" text NOT NULL, ` +
        `FOREIGN KEY ("fk_paper_instance_id") REFERENCES "paper_instance" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_paper_trade_fk_paper_instance_id" ON "paper_trade" ("fk_paper_instance_id")`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_paper_trade_instance_intent" ON "paper_trade" ("fk_paper_instance_id", "intent_id")`,
    )
    await queryRunner.query(
      `CREATE TABLE "paper_funding" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_paper_instance_id" text NOT NULL, ` +
        `"fk_paper_trade_id" integer, ` +
        `"settled_at_ms" integer NOT NULL, ` +
        `"rate" real NOT NULL, ` +
        `"price" real NOT NULL, ` +
        `"amount" real, ` +
        `"created_at" text NOT NULL, ` +
        `FOREIGN KEY ("fk_paper_instance_id") REFERENCES "paper_instance" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION, ` +
        `FOREIGN KEY ("fk_paper_trade_id") REFERENCES "paper_trade" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_paper_funding_fk_paper_instance_id" ON "paper_funding" ("fk_paper_instance_id")`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_paper_funding_instance_settled" ON "paper_funding" ("fk_paper_instance_id", "settled_at_ms")`,
    )
    await queryRunner.query(
      `CREATE TABLE "paper_equity" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_paper_instance_id" text NOT NULL, ` +
        `"bar_time_ms" integer NOT NULL, ` +
        `"equity" real NOT NULL, ` +
        `"cash" real NOT NULL, ` +
        `"open_pnl" real NOT NULL, ` +
        `FOREIGN KEY ("fk_paper_instance_id") REFERENCES "paper_instance" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_paper_equity_instance_bar" ON "paper_equity" ("fk_paper_instance_id", "bar_time_ms")`,
    )
    await queryRunner.query(
      `CREATE TABLE "paper_event" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_paper_instance_id" text NOT NULL, ` +
        `"type" text NOT NULL, ` +
        `"detail" text NOT NULL, ` +
        `"created_at" text NOT NULL, ` +
        `FOREIGN KEY ("fk_paper_instance_id") REFERENCES "paper_instance" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_paper_event_fk_paper_instance_id" ON "paper_event" ("fk_paper_instance_id")`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "idx_paper_event_fk_paper_instance_id"`)
    await queryRunner.query(`DROP TABLE "paper_event"`)
    await queryRunner.query(`DROP INDEX "idx_paper_equity_instance_bar"`)
    await queryRunner.query(`DROP TABLE "paper_equity"`)
    await queryRunner.query(`DROP INDEX "idx_paper_funding_instance_settled"`)
    await queryRunner.query(`DROP INDEX "idx_paper_funding_fk_paper_instance_id"`)
    await queryRunner.query(`DROP TABLE "paper_funding"`)
    await queryRunner.query(`DROP INDEX "idx_paper_trade_instance_intent"`)
    await queryRunner.query(`DROP INDEX "idx_paper_trade_fk_paper_instance_id"`)
    await queryRunner.query(`DROP TABLE "paper_trade"`)
    await queryRunner.query(`DROP INDEX "idx_paper_instance_status"`)
    await queryRunner.query(`DROP INDEX "idx_paper_instance_fk_user_id"`)
    await queryRunner.query(`DROP TABLE "paper_instance"`)
  }
}
