import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

@Entity('layout_share')
@Index('idx_layout_share_fk_layout_id', ['layoutId'])
@Index('idx_layout_share_fk_user_id', ['userId'])
@Index('idx_layout_share_token_hash', ['tokenHash'], { unique: true })
export class LayoutShareEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_layout_id' })
  layoutId!: number

  @Column({ type: 'integer', name: 'fk_user_id' })
  userId!: number

  @Column({ type: 'text', name: 'token_hash' })
  tokenHash!: string

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string

  @Column({ type: 'text', name: 'revoked_at', nullable: true })
  revokedAt!: string | null
}
