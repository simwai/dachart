import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

@Entity('script_grant')
@Index('idx_script_grant_fk_script_id', ['scriptId'])
@Index('idx_script_grant_fk_grantee_user_id', ['granteeUserId'])
export class ScriptGrantEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_script_id' })
  scriptId!: number

  @Column({ type: 'integer', name: 'fk_owner_user_id' })
  ownerUserId!: number

  @Column({ type: 'integer', name: 'fk_grantee_user_id' })
  granteeUserId!: number

  @Column({ type: 'text', name: 'level' })
  level!: string

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string

  @Column({ type: 'text', name: 'revoked_at', nullable: true })
  revokedAt!: string | null
}
