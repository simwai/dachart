import { Entity, Index, PrimaryGeneratedColumn, Column } from "typeorm"

@Entity("price_alert")
@Index("idx_price_alert_fk_user_id", ["userId"])
export class PriceAlertEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "text", name: "symbol_id" })
  symbolId!: string

  @Column({ type: "text", name: "timeframe" })
  timeframe!: string

  @Column({ type: "text", name: "condition" })
  condition!: string

  @Column({ type: "real", name: "level" })
  level!: number

  @Column({ type: "boolean", name: "is_active" })
  isActive!: boolean

  @Column({ type: "text", name: "created_at" })
  createdAt!: string

  @Column({ type: "text", name: "updated_at" })
  updatedAt!: string

  @Column({ type: "text", name: "last_triggered_at", nullable: true })
  lastTriggeredAt!: string | null
}
