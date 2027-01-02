import { Entity, PrimaryColumn, Column } from 'typeorm'

/**
 * Internal bookkeeping, never exposed by any API: which account
 * currently holds a Community Best key. It exists for the account
 * opt-out (withdrawing a held title) and for contributor counting.
 * The primary key IS the champion key, so there is at most one
 * holder per key by construction. Foreign key: fk_user_id ->
 * user.id (constraint created by the CommunityBest migration).
 */
@Entity('community_best_holder')
export class CommunityBestHolderEntity {
  @PrimaryColumn({ type: 'text', name: 'script_key' })
  scriptKey!: string

  @PrimaryColumn({ type: 'text', name: 'exchange' })
  exchange!: string

  @PrimaryColumn({ type: 'text', name: 'symbol_id' })
  symbolId!: string

  @PrimaryColumn({ type: 'text', name: 'timeframe' })
  timeframe!: string

  @Column({ type: 'integer', name: 'fk_user_id' })
  userId!: number
}
