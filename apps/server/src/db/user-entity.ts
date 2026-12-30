import { Entity, Index, PrimaryGeneratedColumn, Column } from "typeorm"

@Entity("user")
@Index("idx_user_email", ["email"], { unique: true })
export class UserEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "text", name: "email" })
  email!: string

  @Column({ type: "text", name: "password_hash" })
  passwordHash!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string

  @Column({ type: "text", name: "updated_at" })
  updatedAt!: string
}
