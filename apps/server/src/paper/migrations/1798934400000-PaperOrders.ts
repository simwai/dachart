// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
import type { MigrationInterface, QueryRunner } from 'typeorm'

export class PaperOrders1798934400000 implements MigrationInterface {
  name = 'PaperOrders1798934400000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "paper_order" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_paper_instance_id" text NOT NULL, ` +
        `"intent_id" text NOT NULL, ` +
        `"side" text NOT NULL, ` +
        `"qty" real NOT NULL, ` +
        `"kind" text NOT NULL, ` +
        `"state" text NOT NULL, ` +
        `"filled_qty" real NOT NULL, ` +
        `"fill_price" real, ` +
        `"filled_at_ms" integer, ` +
        `"history_json" text NOT NULL, ` +
        `"created_at" text NOT NULL, ` +
        `"updated_at" text NOT NULL)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_paper_order_fk_paper_instance_id" ON "paper_order" ("fk_paper_instance_id")`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_paper_order_instance_intent" ON "paper_order" ("fk_paper_instance_id", "intent_id")`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "paper_order"`)
  }
}
