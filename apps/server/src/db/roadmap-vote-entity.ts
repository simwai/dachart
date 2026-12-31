import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

@Entity('roadmap_vote')
@Index('idx_roadmap_vote_feature_id_voter_key', ['featureId', 'voterKey'], { unique: true })
@Index('idx_roadmap_vote_feature_id', ['featureId'])
export class RoadmapVoteEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'text', name: 'feature_id' })
  featureId!: string

  // SHA-256 of the browser's random voter id: enough to dedupe one
  // browser per feature, useless for identifying anyone.
  @Column({ type: 'text', name: 'voter_key' })
  voterKey!: string

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string
}
