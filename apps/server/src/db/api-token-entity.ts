import { Entity, Index, PrimaryGeneratedColumn, Column } from "typeorm"

@Entity("api_token")
@Index("idx_api_token_fk_user_id", ["userId"])
@Index("idx_api_token_token_hash", ["tokenHash"], { unique: true })
export class ApiTokenEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "text", name: "name" })
  name!: string

  @Column({ type: "text", name: "token_hash" })
  tokenHash!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string

  @Column({ type: "text", name: "last_used_at", nullable: true })
  lastUsedAt!: string | null

  @Column({ type: "text", name: "revoked_at", nullable: true })
  revokedAt!: string | null
}
