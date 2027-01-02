import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

/**
 * The one reigning Community Best champion for a key: the best
 * known parameter set for one exact script version (script_key =
 * SHA-256 of the source, as in param_set) on one market
 * (exchange + symbol_id in the candle vocabulary) and timeframe.
 * Every non-key attribute is a fact of the single run that won the
 * key, so the row is replaced whole on a title change; the replaced
 * stand moves to community_best_history. There is deliberately no
 * user column here: the champion is anonymous. Which account holds
 * the key lives in community_best_holder (internal, never exposed);
 * this row carries only the aggregate contributor_count.
 */
@Entity('community_best')
@Index('idx_community_best_key', ['scriptKey', 'exchange', 'symbolId', 'timeframe'], {
  unique: true,
})
export class CommunityBestEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'text', name: 'script_key' })
  scriptKey!: string

  /** Normalised source id, as in candle.source ('bybit', ...). */
  @Column({ type: 'text', name: 'exchange' })
  exchange!: string

  /** Normalised symbol id, as in candle.symbol_id, no prefix. */
  @Column({ type: 'text', name: 'symbol_id' })
  symbolId!: string

  @Column({ type: 'text', name: 'timeframe' })
  timeframe!: string

  /** The full input record as JSON (see ParamSetInputs). */
  @Column({ type: 'text', name: 'inputs' })
  inputs!: string

  /** v1 admits only 'stern' (the window STERN). */
  @Column({ type: 'text', name: 'score_kind' })
  scoreKind!: string

  /** The champion's window STERN on ITS OWN data window. */
  @Column({ type: 'real', name: 'score' })
  score!: number

  /** Walk-forward champions: the stitched out-of-sample score.
   * Null for single-window runs. */
  @Column({ type: 'real', name: 'oos_score', nullable: true })
  oosScore!: number | null

  @Column({ type: 'real', name: 'net_profit_pct', nullable: true })
  netProfitPct!: number | null

  @Column({ type: 'real', name: 'max_drawdown_pct', nullable: true })
  maxDrawdownPct!: number | null

  @Column({ type: 'integer', name: 'closed_trades' })
  closedTrades!: number

  @Column({ type: 'integer', name: 'window_first_bar_ms' })
  windowFirstBarMs!: number

  @Column({ type: 'integer', name: 'window_last_bar_ms' })
  windowLastBarMs!: number

  @Column({ type: 'integer', name: 'bar_count' })
  barCount!: number

  @Column({ type: 'text', name: 'run_type' })
  runType!: string

  /** How many title changes to another account this key has seen,
   * plus the first champion (see CommunityBestService for the exact
   * counting approximation). */
  @Column({ type: 'integer', name: 'contributor_count', default: 1 })
  contributorCount!: number

  /** How many challengers this champion has survived. */
  @Column({ type: 'integer', name: 'challenge_count', default: 0 })
  challengeCount!: number

  /** When the winning run completed (epoch ms). */
  @Column({ type: 'integer', name: 'run_at_ms' })
  runAtMs!: number

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string

  @Column({ type: 'text', name: 'updated_at' })
  updatedAt!: string
}
