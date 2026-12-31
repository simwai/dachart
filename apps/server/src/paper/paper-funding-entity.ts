import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

@Entity('paper_funding')
@Index('idx_paper_funding_fk_paper_instance_id', ['instanceId'])
@Index('idx_paper_funding_instance_settled', ['instanceId', 'settledAtMs'], { unique: true })
export class PaperFundingEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'text', name: 'fk_paper_instance_id' })
  instanceId!: string

  // Null while the position that earned the settlement is still open;
  // backfilled with the trade id when the trade closes.
  @Column({ type: 'integer', name: 'fk_paper_trade_id', nullable: true })
  tradeId!: number | null

  @Column({ type: 'integer', name: 'settled_at_ms' })
  settledAtMs!: number

  @Column({ type: 'real', name: 'rate' })
  rate!: number

  @Column({ type: 'real', name: 'price' })
  price!: number

  // Null marks an uncovered settlement: the amount is unknown, and an
  // unknown cost is reported as unknown, never zero-filled.
  @Column({ type: 'real', name: 'amount', nullable: true })
  amount!: number | null

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string
}
