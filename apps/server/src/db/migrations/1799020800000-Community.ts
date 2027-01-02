// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
import type { MigrationInterface, QueryRunner } from 'typeorm'

export class Community1799020800000 implements MigrationInterface {
  name = 'Community1799020800000'

  async up(queryRunner: QueryRunner): Promise<void> {
    // The public author name a profile and a byline show. Nullable:
    // accounts registered before profiles existed carry none, and
    // every read falls back to the email's local part.
    await queryRunner.query(`ALTER TABLE "user" ADD COLUMN "display_name" text`)
    await queryRunner.query(
      `CREATE TABLE "publication" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"fk_script_id" integer NOT NULL, ` +
        `"title" text NOT NULL, ` +
        `"description" text NOT NULL, ` +
        `"kind" text, ` +
        `"source" text NOT NULL, ` +
        `"symbols" text NOT NULL, ` +
        `"licence_note" text NOT NULL, ` +
        `"original_author" text, ` +
        `"editors_pick" integer NOT NULL, ` +
        `"hidden" integer NOT NULL, ` +
        `"published_at" text NOT NULL, ` +
        `"updated_at" text NOT NULL)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_publication_fk_user_id" ON "publication" ("fk_user_id")`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_publication_fk_script_id" ON "publication" ("fk_script_id")`,
    )
    await queryRunner.query(
      `CREATE TABLE "publication_version" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_publication_id" integer NOT NULL, ` +
        `"note" text NOT NULL, ` +
        `"created_at" text NOT NULL)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_publication_version_fk_publication_id" ON "publication_version" ("fk_publication_id")`,
    )
    await queryRunner.query(
      `CREATE TABLE "script_boost" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_publication_id" integer NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"created_at" text NOT NULL)`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_script_boost_fk_publication_id_fk_user_id" ON "script_boost" ("fk_publication_id", "fk_user_id")`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_script_boost_fk_publication_id" ON "script_boost" ("fk_publication_id")`,
    )
    await queryRunner.query(
      `CREATE TABLE "publication_comment" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_publication_id" integer NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"body" text NOT NULL, ` +
        `"created_at" text NOT NULL)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_publication_comment_fk_publication_id" ON "publication_comment" ("fk_publication_id")`,
    )
    await queryRunner.query(
      `CREATE TABLE "community_report" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_publication_id" integer NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"reason" text NOT NULL, ` +
        `"created_at" text NOT NULL)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_community_report_fk_publication_id" ON "community_report" ("fk_publication_id")`,
    )
    await queryRunner.query(
      `CREATE TABLE "symbol_follow" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"symbol_id" text NOT NULL, ` +
        `"created_at" text NOT NULL)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_symbol_follow_fk_user_id" ON "symbol_follow" ("fk_user_id")`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_symbol_follow_fk_user_id_symbol_id" ON "symbol_follow" ("fk_user_id", "symbol_id")`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "idx_symbol_follow_fk_user_id_symbol_id"`)
    await queryRunner.query(`DROP INDEX "idx_symbol_follow_fk_user_id"`)
    await queryRunner.query(`DROP TABLE "symbol_follow"`)
    await queryRunner.query(`DROP INDEX "idx_community_report_fk_publication_id"`)
    await queryRunner.query(`DROP TABLE "community_report"`)
    await queryRunner.query(`DROP INDEX "idx_publication_comment_fk_publication_id"`)
    await queryRunner.query(`DROP TABLE "publication_comment"`)
    await queryRunner.query(`DROP INDEX "idx_script_boost_fk_publication_id"`)
    await queryRunner.query(`DROP INDEX "idx_script_boost_fk_publication_id_fk_user_id"`)
    await queryRunner.query(`DROP TABLE "script_boost"`)
    await queryRunner.query(`DROP INDEX "idx_publication_version_fk_publication_id"`)
    await queryRunner.query(`DROP TABLE "publication_version"`)
    await queryRunner.query(`DROP INDEX "idx_publication_fk_script_id"`)
    await queryRunner.query(`DROP INDEX "idx_publication_fk_user_id"`)
    await queryRunner.query(`DROP TABLE "publication"`)
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "display_name"`)
  }
}
