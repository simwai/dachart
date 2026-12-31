import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

@Entity('paper_trade')
@Index('idx_paper_trade_fk_paper_instance_id', ['instanceId'])
@Index('idx_paper_trade_instance_intent', ['instanceId', 'intentId'], { unique: true })
export class PaperTradeEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'text', name: 'fk_paper_instance_id' })
  instanceId!: string

  @Column({ type: 'text', name: 'engine_trade_id' })
  engineTradeId!: string

  // The exit leg's intent id; together with the instance it is the
  // idempotency key that makes a re-delivered evaluation a no-op.
  @Column({ type: 'text', name: 'intent_id' })
  intentId!: string

  @Column({ type: 'text', name: 'direction' })
  direction!: string

  @Column({ type: 'integer', name: 'entry_time_ms' })
  entryTimeMs!: number

  @Column({ type: 'integer', name: 'exit_time_ms' })
  exitTimeMs!: number

  @Column({ type: 'real', name: 'entry_price' })
  entryPrice!: number

  @Column({ type: 'real', name: 'exit_price' })
  exitPrice!: number

  @Column({ type: 'real', name: 'qty' })
  qty!: number

  /** Net of commission: the engine's trade P&L carries it inside. */
  @Column({ type: 'real', name: 'pnl' })
  pnl!: number

  // Null, not zero: the engine does not break commission out of its
  // trade P&L, so a per-trade fee figure does not exist to report.
  @Column({ type: 'real', name: 'fee_total', nullable: true })
  feeTotal!: number | null

  @Column({ type: 'real', name: 'funding_total', nullable: true })
  fundingTotal!: number | null

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string
}
