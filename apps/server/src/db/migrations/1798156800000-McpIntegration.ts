// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
import type { MigrationInterface, QueryRunner } from 'typeorm'

export class McpIntegration1798156800000 implements MigrationInterface {
  name = 'McpIntegration1798156800000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "api_token" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"name" text NOT NULL, ` +
        `"token_hash" text NOT NULL, ` +
        `"created_at" text NOT NULL, ` +
        `"last_used_at" text, ` +
        `"revoked_at" text, ` +
        `FOREIGN KEY ("fk_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(`CREATE INDEX "idx_api_token_fk_user_id" ON "api_token" ("fk_user_id")`)
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_api_token_token_hash" ON "api_token" ("token_hash")`,
    )
    await queryRunner.query(
      `CREATE TABLE "result_package" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"title" text NOT NULL, ` +
        `"strategy_name" text NOT NULL, ` +
        `"symbol_id" text NOT NULL, ` +
        `"source" text NOT NULL, ` +
        `"timeframe" text NOT NULL, ` +
        `"fidelity_label" text NOT NULL, ` +
        `"fill_model" text NOT NULL, ` +
        `"run_kind" text NOT NULL, ` +
        `"parameters" text NOT NULL, ` +
        `"metrics" text NOT NULL, ` +
        `"equity_unit" text NOT NULL, ` +
        `"equity_curve" text NOT NULL, ` +
        `"trades" text NOT NULL, ` +
        `"created_at" text NOT NULL, ` +
        `FOREIGN KEY ("fk_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_result_package_fk_user_id" ON "result_package" ("fk_user_id")`,
    )
    await queryRunner.query(
      `CREATE TABLE "series_plot" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"fk_result_package_id" integer, ` +
        `"title" text NOT NULL, ` +
        `"symbol_id" text NOT NULL, ` +
        `"source" text NOT NULL, ` +
        `"timeframe" text NOT NULL, ` +
        `"placement" text NOT NULL, ` +
        `"payload" text NOT NULL, ` +
        `"created_at" text NOT NULL, ` +
        `FOREIGN KEY ("fk_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION, ` +
        `FOREIGN KEY ("fk_result_package_id") REFERENCES "result_package" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_series_plot_fk_user_id" ON "series_plot" ("fk_user_id")`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_series_plot_fk_result_package_id" ON "series_plot" ("fk_result_package_id")`,
    )
    await queryRunner.query(
      `CREATE TABLE "pending_view" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"symbol_id" text NOT NULL, ` +
        `"source" text NOT NULL, ` +
        `"timeframe" text NOT NULL, ` +
        `"created_at" text NOT NULL, ` +
        `"consumed_at" text, ` +
        `FOREIGN KEY ("fk_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_pending_view_fk_user_id" ON "pending_view" ("fk_user_id")`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "pending_view"`)
    await queryRunner.query(`DROP TABLE "series_plot"`)
    await queryRunner.query(`DROP TABLE "result_package"`)
    await queryRunner.query(`DROP TABLE "api_token"`)
  }
}
