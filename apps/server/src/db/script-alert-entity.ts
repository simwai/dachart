import { Entity, Index, PrimaryGeneratedColumn, Column } from "typeorm"

@Entity("script_alert")
@Index("idx_script_alert_fk_user_id", ["userId"])
@Index("idx_script_alert_fk_script_id", ["scriptId"])
export class ScriptAlertEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "integer", name: "fk_script_id" })
  scriptId!: number

  @Column({ type: "text", name: "symbol_id" })
  symbolId!: string

  @Column({ type: "text", name: "timeframe" })
  timeframe!: string

  @Column({ type: "text", name: "condition_title" })
  conditionTitle!: string

  @Column({ type: "boolean", name: "is_active" })
  isActive!: boolean

  @Column({ type: "integer", name: "last_evaluated_bar_ms", nullable: true })
  lastEvaluatedBarMs!: number | null

  @Column({ type: "text", name: "created_at" })
  createdAt!: string

  @Column({ type: "text", name: "updated_at" })
  updatedAt!: string

  @Column({ type: "text", name: "last_triggered_at", nullable: true })
  lastTriggeredAt!: string | null
}
