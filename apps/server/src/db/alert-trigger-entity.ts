import { Entity, Index, PrimaryGeneratedColumn, Column } from "typeorm"

@Entity("alert_trigger")
@Index("idx_alert_trigger_fk_alert_id", ["alertId"])
export class AlertTriggerEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_alert_id" })
  alertId!: number

  @Column({ type: "text", name: "triggered_at" })
  triggeredAt!: string

  @Column({ type: "real", name: "price" })
  price!: number
}
