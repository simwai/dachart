// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
import type { MigrationInterface, QueryRunner } from 'typeorm'

export class ScriptKind1798848000000 implements MigrationInterface {
  name = 'ScriptKind1798848000000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "script" ADD COLUMN "kind" text`)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "script" DROP COLUMN "kind"`)
  }
}
