import { Entity, Index, PrimaryGeneratedColumn, Column } from "typeorm"

@Entity("feedback")
@Index("idx_feedback_fk_user_id", ["userId"])
export class FeedbackEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id", nullable: true })
  userId!: number | null

  @Column({ type: "text", name: "email", nullable: true })
  email!: string | null

  @Column({ type: "text", name: "category" })
  category!: string

  @Column({ type: "text", name: "message" })
  message!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string
}
