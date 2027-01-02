import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

/**
 * One dethroned champion: the full stand that held a Community Best
 * key until a challenger beat it (or its holder withdrew it via the
 * account opt-out). This is the audit trail and the operator's
 * rollback reserve; it is never served by the API. champion_rescore
 * records how the dethroned champion scored when re-evaluated on
 * the challenger's window in the fight that dethroned it; it is
 * null when the fight was decided by the fallback window comparison
 * or by a withdrawal.
 */
@Entity('community_best_history')
@Index('idx_community_best_history_key', ['scriptKey', 'exchange', 'symbolId', 'timeframe'])
export class CommunityBestHistoryEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'text', name: 'script_key' })
  scriptKey!: string

  @Column({ type: 'text', name: 'exchange' })
  exchange!: string

  @Column({ type: 'text', name: 'symbol_id' })
  symbolId!: string

  @Column({ type: 'text', name: 'timeframe' })
  timeframe!: string

  /** The full input record as JSON (see ParamSetInputs). */
  @Column({ type: 'text', name: 'inputs' })
  inputs!: string

  @Column({ type: 'real', name: 'score' })
  score!: number

  @Column({ type: 'real', name: 'oos_score', nullable: true })
  oosScore!: number | null

  @Column({ type: 'integer', name: 'closed_trades' })
  closedTrades!: number

  @Column({ type: 'integer', name: 'window_first_bar_ms' })
  windowFirstBarMs!: number

  @Column({ type: 'integer', name: 'window_last_bar_ms' })
  windowLastBarMs!: number

  @Column({ type: 'integer', name: 'run_at_ms' })
  runAtMs!: number

  @Column({ type: 'real', name: 'champion_rescore', nullable: true })
  championRescore!: number | null

  /** When the stand lost the title (TEXT epoch seconds). */
  @Column({ type: 'text', name: 'dethroned_at' })
  dethronedAt!: string
}
