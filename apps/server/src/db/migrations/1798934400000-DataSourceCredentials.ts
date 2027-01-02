// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
import type { MigrationInterface, QueryRunner } from 'typeorm'

export class DataSourceCredentials1798934400000 implements MigrationInterface {
  name = 'DataSourceCredentials1798934400000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "data_source_credential" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"fk_user_id" integer NOT NULL, ` +
        `"source" text NOT NULL, ` +
        `"environment" text NOT NULL, ` +
        `"secret_ciphertext" text NOT NULL, ` +
        `"secret_hint" text NOT NULL, ` +
        `"created_at" text NOT NULL, ` +
        `"updated_at" text NOT NULL)`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_data_source_credential_fk_user_id" ON "data_source_credential" ("fk_user_id")`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_data_source_credential_user_source" ON "data_source_credential" ("fk_user_id", "source")`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "idx_data_source_credential_user_source"`)
    await queryRunner.query(`DROP INDEX "idx_data_source_credential_fk_user_id"`)
    await queryRunner.query(`DROP TABLE "data_source_credential"`)
  }
}
