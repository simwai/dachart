import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

@Entity('refresh_session')
@Index('idx_refresh_session_fk_user_id', ['userId'])
@Index('idx_refresh_session_token_hash', ['tokenHash'], { unique: true })
export class RefreshSessionEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_user_id' })
  userId!: number

  @Column({ type: 'text', name: 'token_hash' })
  tokenHash!: string

  @Column({ type: 'text', name: 'expires_at' })
  expiresAt!: string

  @Column({ type: 'text', name: 'revoked_at', nullable: true })
  revokedAt!: string | null

  @Column({ type: 'integer', name: 'fk_replaced_by_id', nullable: true })
  replacedById!: number | null

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string

  @Column({ type: 'text', name: 'updated_at' })
  updatedAt!: string
}
