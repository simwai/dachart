// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
import type { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * The publication view counter. Existing rows start at 0: views were
 * never counted before this column existed, and inventing a history
 * would state a number nobody measured.
 */
export class PublicationViews1799107200000 implements MigrationInterface {
  name = 'PublicationViews1799107200000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "publication" ADD COLUMN "views" integer NOT NULL DEFAULT 0`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "publication" DROP COLUMN "views"`)
  }
}
