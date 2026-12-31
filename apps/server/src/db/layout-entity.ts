import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

@Entity('layout')
@Index('idx_layout_fk_user_id', ['userId'])
@Index('idx_layout_fk_user_id_name', ['userId', 'name'], { unique: true })
export class LayoutEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_user_id' })
  userId!: number

  @Column({ type: 'text', name: 'name' })
  name!: string

  @Column({ type: 'text', name: 'state' })
  state!: string

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string

  @Column({ type: 'text', name: 'updated_at' })
  updatedAt!: string
}
