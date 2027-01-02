import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

/** One flat comment under a publication. v1 has no threading and no
 * comment boosts: the row is the whole model. Foreign keys:
 * fk_publication_id -> publication.id, fk_user_id -> user.id
 * (migration 1799280000000). */
@Entity('publication_comment')
@Index('idx_publication_comment_fk_publication_id', ['publicationId'])
export class PublicationCommentEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_publication_id' })
  publicationId!: number

  @Column({ type: 'integer', name: 'fk_user_id' })
  userId!: number

  @Column({ type: 'text', name: 'body' })
  body!: string

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string
}
