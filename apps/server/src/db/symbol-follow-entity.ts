import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

/**
 * One symbol a user follows for community purposes — the watchlist's
 * community extension. The follow steers the Following feed only; it
 * is not a social edge and no one can see anyone else's follows.
 * Foreign key: fk_user_id -> user.id (migration 1799280000000).
 */
@Entity('symbol_follow')
@Index('idx_symbol_follow_fk_user_id', ['userId'])
@Index('idx_symbol_follow_fk_user_id_symbol_id', ['userId', 'symbolId'], { unique: true })
export class SymbolFollowEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_user_id' })
  userId!: number

  @Column({ type: 'text', name: 'symbol_id' })
  symbolId!: string

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string
}
