import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

/**
 * One stored parameter set. `kind` separates the automatic run
 * history ('run': the winner of a completed run, written by the
 * client that computed it, deduplicated per user by `run_key`)
 * from the sets a user kept by hand ('named': a top-sets
 * candidate under their own name, the only rows that carry a
 * `name` and the only rows that can be renamed or deleted).
 * The origin columns (symbol, timeframe, score) describe the run
 * the parameters came from; they are a label, not a restriction.
 * Foreign key: fk_user_id -> user.id (migration 1799280000000).
 */
@Entity('param_set')
@Index('idx_param_set_fk_user_id_script_key', ['userId', 'scriptKey'])
@Index('idx_param_set_fk_user_id_run_key', ['userId', 'runKey'], { unique: true })
export class ParamSetEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_user_id' })
  userId!: number

  /** The script identity (SHA-256 of the script source): the same
   * key the run record itself carries, so a set and its script
   * version stay together. */
  @Column({ type: 'text', name: 'script_key' })
  scriptKey!: string

  @Column({ type: 'text', name: 'script_title' })
  scriptTitle!: string

  @Column({ type: 'text', name: 'kind' })
  kind!: string

  @Column({ type: 'text', name: 'name', nullable: true })
  name!: string | null

  @Column({ type: 'text', name: 'run_key', nullable: true })
  runKey!: string | null

  @Column({ type: 'text', name: 'run_type', nullable: true })
  runType!: string | null

  @Column({ type: 'text', name: 'symbol' })
  symbol!: string

  @Column({ type: 'text', name: 'timeframe' })
  timeframe!: string

  @Column({ type: 'text', name: 'score_kind' })
  scoreKind!: string

  @Column({ type: 'real', name: 'score', nullable: true })
  score!: number | null

  @Column({ type: 'integer', name: 'closed_trades', nullable: true })
  closedTrades!: number | null

  /** The full input record as JSON (see ParamSetInputs). */
  @Column({ type: 'text', name: 'inputs' })
  inputs!: string

  /** When the producing run completed (epoch ms). */
  @Column({ type: 'integer', name: 'run_at_ms' })
  runAtMs!: number

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string

  @Column({ type: 'text', name: 'updated_at' })
  updatedAt!: string
}
