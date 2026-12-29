// Forward-only: never edit this migration after it has been applied --
// deployed databases have already run it.
import type { MigrationInterface, QueryRunner } from "typeorm"

export class RoadmapVotes1798761600000 implements MigrationInterface {
  name = "RoadmapVotes1798761600000"

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "roadmap_vote" (` +
        `"id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, ` +
        `"feature_id" text NOT NULL, ` +
        `"voter_key" text NOT NULL, ` +
        `"created_at" text NOT NULL)`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_roadmap_vote_feature_id_voter_key" ON "roadmap_vote" ("feature_id", "voter_key")`,
    )
    await queryRunner.query(
      `CREATE INDEX "idx_roadmap_vote_feature_id" ON "roadmap_vote" ("feature_id")`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "idx_roadmap_vote_feature_id"`)
    await queryRunner.query(`DROP INDEX "idx_roadmap_vote_feature_id_voter_key"`)
    await queryRunner.query(`DROP TABLE "roadmap_vote"`)
  }
}
