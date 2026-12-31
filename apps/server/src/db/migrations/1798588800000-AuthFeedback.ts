// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
import type { MigrationInterface, QueryRunner } from 'typeorm'

export class AuthFeedback1798588800000 implements MigrationInterface {
  name = 'AuthFeedback1798588800000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "password_reset_token" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"token_hash" text NOT NULL, ` +
        `"expires_at" text NOT NULL, ` +
        `"used_at" text, ` +
        `"created_at" text NOT NULL, ` +
        `FOREIGN KEY ("fk_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_password_reset_token_fk_user_id" ON "password_reset_token" ("fk_user_id")`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_password_reset_token_token_hash" ON "password_reset_token" ("token_hash")`,
    )
    await queryRunner.query(
      `CREATE TABLE "feedback" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_user_id" integer, ` +
        `"email" text, ` +
        `"category" text NOT NULL, ` +
        `"message" text NOT NULL, ` +
        `"created_at" text NOT NULL, ` +
        `FOREIGN KEY ("fk_user_id") REFERENCES "user" ("id") ` +
        `ON UPDATE NO ACTION ON DELETE NO ACTION)`,
    )
    await queryRunner.query(`CREATE INDEX "idx_feedback_fk_user_id" ON "feedback" ("fk_user_id")`)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "idx_feedback_fk_user_id"`)
    await queryRunner.query(`DROP TABLE "feedback"`)
    await queryRunner.query(`DROP INDEX "idx_password_reset_token_token_hash"`)
    await queryRunner.query(`DROP INDEX "idx_password_reset_token_fk_user_id"`)
    await queryRunner.query(`DROP TABLE "password_reset_token"`)
  }
}
