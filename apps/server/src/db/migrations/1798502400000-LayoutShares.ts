// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
import type { MigrationInterface, QueryRunner } from "typeorm"

export class LayoutShares1798502400000 implements MigrationInterface {
  name = "LayoutShares1798502400000"

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "layout_share" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_layout_id" integer NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"token_hash" text NOT NULL, ` +
        `"created_at" text NOT NULL, ` +
        `"revoked_at" text, ` +
        `FOREIGN KEY ("fk_layout_id") REFERENCES "layout" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION, ` +
        `FOREIGN KEY ("fk_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_layout_share_fk_layout_id" ON "layout_share" ("fk_layout_id")`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_layout_share_fk_user_id" ON "layout_share" ("fk_user_id")`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_layout_share_token_hash" ON "layout_share" ("token_hash")`,
    )
    await queryRunner.query(
      `CREATE TABLE "share_snapshot" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_layout_id" integer NOT NULL, ` +
        `"fk_published_by_user_id" integer NOT NULL, ` +
        `"payload" text NOT NULL, ` +
        `"published_at" text NOT NULL, ` +
        `FOREIGN KEY ("fk_layout_id") REFERENCES "layout" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION, ` +
        `FOREIGN KEY ("fk_published_by_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_share_snapshot_fk_layout_id" ON "share_snapshot" ("fk_layout_id")`,
    )
    await queryRunner.query(
      `CREATE TABLE "script_grant" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_script_id" integer NOT NULL, ` +
        `"fk_owner_user_id" integer NOT NULL, ` +
        `"fk_grantee_user_id" integer NOT NULL, ` +
        `"level" text NOT NULL, ` +
        `"created_at" text NOT NULL, ` +
        `"revoked_at" text, ` +
        `FOREIGN KEY ("fk_script_id") REFERENCES "script" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION, ` +
        `FOREIGN KEY ("fk_owner_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION, ` +
        `FOREIGN KEY ("fk_grantee_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_script_grant_fk_script_id" ON "script_grant" ("fk_script_id")`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_script_grant_fk_grantee_user_id" ON "script_grant" ("fk_grantee_user_id")`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "idx_script_grant_fk_grantee_user_id"`)
    await queryRunner.query(`DROP INDEX "idx_script_grant_fk_script_id"`)
    await queryRunner.query(`DROP TABLE "script_grant"`)
    await queryRunner.query(`DROP INDEX "idx_share_snapshot_fk_layout_id"`)
    await queryRunner.query(`DROP TABLE "share_snapshot"`)
    await queryRunner.query(`DROP INDEX "idx_layout_share_token_hash"`)
    await queryRunner.query(`DROP INDEX "idx_layout_share_fk_user_id"`)
    await queryRunner.query(`DROP INDEX "idx_layout_share_fk_layout_id"`)
    await queryRunner.query(`DROP TABLE "layout_share"`)
  }
}
