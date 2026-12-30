import { Entity, Index, PrimaryGeneratedColumn, Column } from "typeorm"

@Entity("pending_view")
@Index("idx_pending_view_fk_user_id", ["userId"])
export class PendingViewEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "text", name: "symbol_id" })
  symbolId!: string

  @Column({ type: "text", name: "source" })
  source!: string

  @Column({ type: "text", name: "timeframe" })
  timeframe!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string

  @Column({ type: "text", name: "consumed_at", nullable: true })
  consumedAt!: string | null
}
