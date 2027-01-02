import { inject, injectable } from 'tsyringe'
import { DATABASE } from '../composition-tokens.js'
import { err, ok, type Result } from 'super-result'
import { QueryFailedError, type Repository } from 'typeorm'

import { ROADMAP_FEATURES, roadmapFeatureById } from '@dachart/shared/roadmap.js'
import { type RoadmapFeatureView } from '@dachart/shared/roadmap-feature-view.interface.js'
import { type RoadmapVoteResponse } from '@dachart/shared/roadmap-vote-response.interface.js'
import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'
import { RoadmapVoteEntity } from '../db/roadmap-vote-entity.js'
import { HttpProblem } from '../http/http-problem.js'
import { hashSecretToken } from '../secret-token.js'

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError && String(error.message).includes('UNIQUE constraint failed')
  )
}

@injectable()
export class RoadmapService {
  private readonly _db: Database

  constructor(@inject(DATABASE) db: Database) {
    this._db = db
  }

  /** The full curated list in display order, each entry with its live vote count. */
  async listFeatures(): Promise<readonly RoadmapFeatureView[]> {
    const rows = await this._votes()
      .createQueryBuilder('vote')
      .select('vote.feature_id', 'featureId')
      .addSelect('COUNT(*)', 'votes')
      .groupBy('vote.feature_id')
      .getRawMany<{ featureId: string; votes: number }>()
    const counts = new Map(rows.map((row) => [row.featureId, Number(row.votes)]))
    return ROADMAP_FEATURES.map((feature) => ({ ...feature, votes: counts.get(feature.id) ?? 0 }))
  }

  /**
   * One vote per feature per browser: a repeat vote from the same
   * browser is answered with the current count and counted=false
   * instead of an error, so the page can simply settle into its
   * already-voted state.
   */
  async castVote(
    featureId: string,
    voterId: string,
  ): Promise<Result<RoadmapVoteResponse, HttpProblem>> {
    const feature = roadmapFeatureById(featureId)
    if (feature === undefined) {
      return err(new HttpProblem(404, 'Unknown Feature', 'This roadmap entry does not exist.'))
    }
    if (feature.status === 'shipped') {
      return err(
        new HttpProblem(
          400,
          'Not Votable',
          'This feature is already shipped and cannot be voted on.',
        ),
      )
    }
    const voterKey = hashSecretToken(voterId)
    const existing = await this._votes().findOne({ where: { featureId, voterKey } })
    if (existing !== null) {
      return ok({ featureId, votes: await this._countFor(featureId), counted: false })
    }
    try {
      await this._votes().save({ featureId, voterKey, createdAt: epochSecondsNow() })
    } catch (error) {
      // A concurrent vote from the same browser won the insert race;
      // the unique index kept the count honest, so report it as a repeat.
      // Anything else is the unexpected-failure problem, spelled out as
      // a value so it matches what the responder would have made of it.
      if (!isUniqueViolation(error)) {
        return err(new HttpProblem(500, 'Internal Server Error', 'An unexpected error occurred.'))
      }
      return ok({ featureId, votes: await this._countFor(featureId), counted: false })
    }
    return ok({ featureId, votes: await this._countFor(featureId), counted: true })
  }

  private async _countFor(featureId: string): Promise<number> {
    return this._votes().count({ where: { featureId } })
  }

  private _votes(): Repository<RoadmapVoteEntity> {
    return this._db.getRepository(RoadmapVoteEntity)
  }
}
