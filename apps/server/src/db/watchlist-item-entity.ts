import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

@Entity('watchlist_item')
@Index('idx_watchlist_item_fk_user_id', ['userId'])
@Index('idx_watchlist_item_fk_user_id_symbol_id_source', ['userId', 'symbolId', 'source'], {
  unique: true,
})
export class WatchlistItemEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_user_id' })
  userId!: number

  @Column({ type: 'text', name: 'symbol_id' })
  symbolId!: string

  @Column({ type: 'text', name: 'source' })
  source!: string

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string
}
