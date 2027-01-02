// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
//
// Community Best (design B.2): the global champion tables plus the
// account opt-out column. Unlike the three migrations repaired by
// 1799280000000, the holder table is created WITH its foreign key to
// user from the start.
import type { MigrationInterface, QueryRunner } from 'typeorm'

export class CommunityBest1799366400000 implements MigrationInterface {
  name = 'CommunityBest1799366400000'

  async up(queryRunner: QueryRunner): Promise<void> {
    // Account opt-out for Community Best sharing: 0 = the account's
    // run winners may challenge for titles (the default), 1 = they
    // may not, and titles the account currently holds are withdrawn.
    await queryRunner.query(
      `ALTER TABLE "user" ADD COLUMN "community_best_opt_out" integer NOT NULL DEFAULT 0`,
    )
    await queryRunner.query(
      `CREATE TABLE "community_best" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"script_key" text NOT NULL, ` +
        `"exchange" text NOT NULL, ` +
        `"symbol_id" text NOT NULL, ` +
        `"timeframe" text NOT NULL, ` +
        `"inputs" text NOT NULL, ` +
        `"score_kind" text NOT NULL, ` +
        `"score" real NOT NULL, ` +
        `"oos_score" real, ` +
        `"net_profit_pct" real, ` +
        `"max_drawdown_pct" real, ` +
        `"closed_trades" integer NOT NULL, ` +
        `"window_first_bar_ms" integer NOT NULL, ` +
        `"window_last_bar_ms" integer NOT NULL, ` +
        `"bar_count" integer NOT NULL, ` +
        `"run_type" text NOT NULL, ` +
        `"contributor_count" integer NOT NULL DEFAULT 1, ` +
        `"challenge_count" integer NOT NULL DEFAULT 0, ` +
        `"run_at_ms" integer NOT NULL, ` +
        `"created_at" text NOT NULL, ` +
        `"updated_at" text NOT NULL)`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_community_best_key" ON "community_best" ("script_key", "exchange", "symbol_id", "timeframe")`,
    )
    await queryRunner.query(
      `CREATE TABLE "community_best_history" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"script_key" text NOT NULL, ` +
        `"exchange" text NOT NULL, ` +
        `"symbol_id" text NOT NULL, ` +
        `"timeframe" text NOT NULL, ` +
        `"inputs" text NOT NULL, ` +
        `"score" real NOT NULL, ` +
        `"oos_score" real, ` +
        `"closed_trades" integer NOT NULL, ` +
        `"window_first_bar_ms" integer NOT NULL, ` +
        `"window_last_bar_ms" integer NOT NULL, ` +
        `"run_at_ms" integer NOT NULL, ` +
        `"champion_rescore" real, ` +
        `"dethroned_at" text NOT NULL)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_community_best_history_key" ON "community_best_history" ("script_key", "exchange", "symbol_id", "timeframe")`,
    )
    await queryRunner.query(
      `CREATE TABLE "community_best_holder" (` +
        `"script_key" text NOT NULL, ` +
        `"exchange" text NOT NULL, ` +
        `"symbol_id" text NOT NULL, ` +
        `"timeframe" text NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `PRIMARY KEY ("script_key", "exchange", "symbol_id", "timeframe"), ` +
        `FOREIGN KEY ("fk_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "community_best_holder"`)
    await queryRunner.query(`DROP INDEX "idx_community_best_history_key"`)
    await queryRunner.query(`DROP TABLE "community_best_history"`)
    await queryRunner.query(`DROP INDEX "idx_community_best_key"`)
    await queryRunner.query(`DROP TABLE "community_best"`)
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "community_best_opt_out"`)
  }
}
