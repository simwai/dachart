import { Entity, Index, PrimaryGeneratedColumn, Column } from "typeorm"

@Entity("paper_event")
@Index("idx_paper_event_fk_paper_instance_id", ["instanceId"])
export class PaperEventEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "text", name: "fk_paper_instance_id" })
  instanceId!: string

  @Column({ type: "text", name: "type" })
  type!: string

  @Column({ type: "text", name: "detail" })
  detail!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string
}
