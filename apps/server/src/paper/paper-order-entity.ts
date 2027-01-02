import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm'

/**
 * The execution engine's order journal: one row per order, created
 * before the order is submitted anywhere, with its full transition
 * history as JSON. Terminal-state corrections happen only through
 * the reconciliation and land in the same history.
 */
@Entity('paper_order')
@Index('idx_paper_order_fk_paper_instance_id', ['instanceId'])
@Index('idx_paper_order_instance_intent', ['instanceId', 'intentId'], { unique: true })
export class PaperOrderEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'text', name: 'fk_paper_instance_id' })
  instanceId!: string

  @Column({ type: 'text', name: 'intent_id' })
  intentId!: string

  @Column({ type: 'text', name: 'side' })
  side!: string

  @Column({ type: 'real', name: 'qty' })
  qty!: number

  @Column({ type: 'text', name: 'kind' })
  kind!: string

  @Column({ type: 'text', name: 'state' })
  state!: string

  @Column({ type: 'real', name: 'filled_qty' })
  filledQty!: number

  @Column({ type: 'real', name: 'fill_price', nullable: true })
  fillPrice!: number | null

  @Column({ type: 'integer', name: 'filled_at_ms', nullable: true })
  filledAtMs!: number | null

  @Column({ type: 'text', name: 'history_json' })
  historyJson!: string

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string

  @Column({ type: 'text', name: 'updated_at' })
  updatedAt!: string
}
