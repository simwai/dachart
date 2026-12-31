import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

@Entity('share_snapshot')
@Index('idx_share_snapshot_fk_layout_id', ['layoutId'], { unique: true })
export class ShareSnapshotEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_layout_id' })
  layoutId!: number

  @Column({ type: 'integer', name: 'fk_published_by_user_id' })
  publishedByUserId!: number

  @Column({ type: 'text', name: 'payload' })
  payload!: string

  @Column({ type: 'text', name: 'published_at' })
  publishedAt!: string
}
