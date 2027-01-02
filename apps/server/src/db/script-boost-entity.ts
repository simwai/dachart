import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

/**
 * One user's boost on one publication. The row's existence IS the
 * boost: the displayed count is derived by counting rows, and a
 * second toggle deletes the row (un-boost). The unique index is what
 * keeps one account to one boost per publication. Foreign keys:
 * fk_publication_id -> publication.id, fk_user_id -> user.id
 * (migration 1799280000000).
 */
@Entity('script_boost')
@Index('idx_script_boost_fk_publication_id_fk_user_id', ['publicationId', 'userId'], {
  unique: true,
})
@Index('idx_script_boost_fk_publication_id', ['publicationId'])
export class ScriptBoostEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_publication_id' })
  publicationId!: number

  @Column({ type: 'integer', name: 'fk_user_id' })
  userId!: number

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string
}
