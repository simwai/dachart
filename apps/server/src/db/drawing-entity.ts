import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

@Entity('drawing')
@Index('idx_drawing_fk_user_id', ['userId'])
@Index('idx_drawing_fk_layout_id', ['layoutId'], { unique: true })
export class DrawingEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_user_id' })
  userId!: number

  @Column({ type: 'integer', name: 'fk_layout_id' })
  layoutId!: number

  @Column({ type: 'text', name: 'state' })
  state!: string

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string

  @Column({ type: 'text', name: 'updated_at' })
  updatedAt!: string
}
