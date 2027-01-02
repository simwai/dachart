import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

@Entity('script')
@Index('idx_script_fk_user_id', ['userId'])
@Index('idx_script_fk_user_id_name', ['userId', 'name'], { unique: true })
export class ScriptEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_user_id' })
  userId!: number

  @Column({ type: 'text', name: 'name' })
  name!: string

  @Column({ type: 'text', name: 'kind', nullable: true })
  kind!: string | null

  @Column({ type: 'text', name: 'source' })
  source!: string

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string

  @Column({ type: 'text', name: 'updated_at' })
  updatedAt!: string
}
