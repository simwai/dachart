import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

/** One user's report against a publication, filed for the admin
 * queue. Reports never change the publication by themselves; hiding
 * is an admin act on the publication row. Foreign keys:
 * fk_publication_id -> publication.id, fk_user_id -> user.id
 * (migration 1799280000000). */
@Entity('community_report')
@Index('idx_community_report_fk_publication_id', ['publicationId'])
export class CommunityReportEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_publication_id' })
  publicationId!: number

  @Column({ type: 'integer', name: 'fk_user_id' })
  userId!: number

  @Column({ type: 'text', name: 'reason' })
  reason!: string

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string
}
