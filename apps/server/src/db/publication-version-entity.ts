import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

/** One post-window update to a publication: the release note the
 * author shipped with the new source. The version rows are the
 * publication's public change history. Foreign key:
 * fk_publication_id -> publication.id (migration 1799280000000). */
@Entity('publication_version')
@Index('idx_publication_version_fk_publication_id', ['publicationId'])
export class PublicationVersionEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_publication_id' })
  publicationId!: number

  @Column({ type: 'text', name: 'note' })
  note!: string

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string
}
