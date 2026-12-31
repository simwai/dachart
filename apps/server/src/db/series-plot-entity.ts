import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

@Entity('series_plot')
@Index('idx_series_plot_fk_user_id', ['userId'])
@Index('idx_series_plot_fk_result_package_id', ['resultPackageId'])
export class SeriesPlotEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_user_id' })
  userId!: number

  @Column({ type: 'integer', name: 'fk_result_package_id', nullable: true })
  resultPackageId!: number | null

  @Column({ type: 'text', name: 'title' })
  title!: string

  @Column({ type: 'text', name: 'symbol_id' })
  symbolId!: string

  @Column({ type: 'text', name: 'source' })
  source!: string

  @Column({ type: 'text', name: 'timeframe' })
  timeframe!: string

  @Column({ type: 'text', name: 'placement' })
  placement!: string

  @Column({ type: 'text', name: 'payload' })
  payload!: string

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string
}
