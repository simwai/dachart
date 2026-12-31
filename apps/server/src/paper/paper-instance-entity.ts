import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

/**
 * The paper service's own tables. They live in the paper database, not
 * the API's: the service owns its accounts end to end, and the API
 * process never writes execution state.
 */
@Entity('paper_instance')
@Index('idx_paper_instance_fk_user_id', ['userId'])
@Index('idx_paper_instance_status', ['status'])
export class PaperInstanceEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  @Column({ type: 'integer', name: 'fk_user_id' })
  userId!: number

  @Column({ type: 'text', name: 'name' })
  name!: string

  @Column({ type: 'integer', name: 'fk_script_id' })
  scriptId!: number

  // Snapshotted at creation: editing the saved script afterwards must
  // never mutate a running instance's strategy.
  @Column({ type: 'text', name: 'source_snapshot' })
  sourceSnapshot!: string

  @Column({ type: 'text', name: 'source' })
  source!: string

  @Column({ type: 'text', name: 'symbol_id' })
  symbolId!: string

  @Column({ type: 'text', name: 'timeframe' })
  timeframe!: string

  @Column({ type: 'text', name: 'inputs' })
  inputs!: string

  @Column({ type: 'text', name: 'properties' })
  properties!: string

  @Column({ type: 'text', name: 'adapter_kind' })
  adapterKind!: string

  @Column({ type: 'text', name: 'status' })
  status!: string

  @Column({ type: 'real', name: 'capital' })
  capital!: number

  @Column({ type: 'text', name: 'currency' })
  currency!: string

  @Column({ type: 'real', name: 'cash' })
  cash!: number

  // The instance's own booked position as JSON (PaperPosition plus its
  // entry intent id), null while flat. The strategy's would-be position
  // is kept separately: the two must never be confused in the UI.
  @Column({ type: 'text', name: 'position_json', nullable: true })
  positionJson!: string | null

  @Column({ type: 'text', name: 'strategy_position_json', nullable: true })
  strategyPositionJson!: string | null

  @Column({ type: 'boolean', name: 'funding_incomplete' })
  fundingIncomplete!: boolean

  @Column({ type: 'integer', name: 'last_evaluated_bar_ms', nullable: true })
  lastEvaluatedBarMs!: number | null

  // The bar watermark at first start: only trades entering after it
  // are ever booked, so warmup history can never become fills.
  @Column({ type: 'integer', name: 'started_bar_ms', nullable: true })
  startedBarMs!: number | null

  @Column({ type: 'integer', name: 'warmup_bars' })
  warmupBars!: number

  @Column({ type: 'text', name: 'last_error', nullable: true })
  lastError!: string | null

  @Column({ type: 'text', name: 'last_evaluated_at', nullable: true })
  lastEvaluatedAt!: string | null

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string

  @Column({ type: 'text', name: 'started_at', nullable: true })
  startedAt!: string | null

  @Column({ type: 'text', name: 'stopped_at', nullable: true })
  stoppedAt!: string | null

  @Column({ type: 'text', name: 'updated_at' })
  updatedAt!: string
}
