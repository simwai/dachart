// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
import type { MigrationInterface, QueryRunner } from "typeorm"

export class ResultUniverse1798243200000 implements MigrationInterface {
  name = "ResultUniverse1798243200000"

  async up(queryRunner: QueryRunner): Promise<void> {
    // Nullable on purpose: packages stored before this column existed
    // have no universe on record, and inventing one for them would
    // falsify the origin block the column feeds.
    await queryRunner.query(`ALTER TABLE "result_package" ADD COLUMN "universe" text`)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "result_package" DROP COLUMN "universe"`)
  }
}
