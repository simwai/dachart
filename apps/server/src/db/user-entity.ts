import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

@Entity('user')
@Index('idx_user_email', ['email'], { unique: true })
export class UserEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'text', name: 'email' })
  email!: string

  @Column({ type: 'text', name: 'password_hash' })
  passwordHash!: string

  /** The public author name profiles and bylines show; null for
   * accounts that predate profiles, whose reads fall back to the
   * email's local part. */
  @Column({ type: 'text', name: 'display_name', nullable: true })
  displayName!: string | null

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string

  @Column({ type: 'text', name: 'updated_at' })
  updatedAt!: string
}
