// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
import type { MigrationInterface, QueryRunner } from "typeorm"

export class RefreshSession1798070400000 implements MigrationInterface {
  name = "RefreshSession1798070400000"

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "refresh_session" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"token_hash" text NOT NULL, ` +
        `"expires_at" text NOT NULL, ` +
        `"revoked_at" text, ` +
        `"fk_replaced_by_id" integer, ` +
        `"created_at" text NOT NULL, ` +
        `"updated_at" text NOT NULL, ` +
        `FOREIGN KEY ("fk_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION, ` +
        `FOREIGN KEY ("fk_replaced_by_id") REFERENCES "refresh_session" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_refresh_session_fk_user_id" ON "refresh_session" ("fk_user_id")`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_refresh_session_token_hash" ON "refresh_session" ("token_hash")`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "refresh_session"`)
  }
}
