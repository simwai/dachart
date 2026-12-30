import { Entity, Index, PrimaryGeneratedColumn, Column } from "typeorm"

@Entity("password_reset_token")
@Index("idx_password_reset_token_fk_user_id", ["userId"])
@Index("idx_password_reset_token_token_hash", ["tokenHash"], { unique: true })
export class PasswordResetTokenEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "text", name: "token_hash" })
  tokenHash!: string

  @Column({ type: "text", name: "expires_at" })
  expiresAt!: string

  @Column({ type: "text", name: "used_at", nullable: true })
  usedAt!: string | null

  @Column({ type: "text", name: "created_at" })
  createdAt!: string
}
