import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

@Entity('result_package')
@Index('idx_result_package_fk_user_id', ['userId'])
export class ResultPackageEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_user_id' })
  userId!: number

  @Column({ type: 'text', name: 'title' })
  title!: string

  @Column({ type: 'text', name: 'strategy_name' })
  strategyName!: string

  @Column({ type: 'text', name: 'symbol_id' })
  symbolId!: string

  @Column({ type: 'text', name: 'source' })
  source!: string

  @Column({ type: 'text', name: 'timeframe' })
  timeframe!: string

  @Column({ type: 'text', name: 'fidelity_label' })
  fidelityLabel!: string

  @Column({ type: 'text', name: 'fill_model' })
  fillModel!: string

  @Column({ type: 'text', name: 'universe', nullable: true })
  universe!: string | null

  @Column({ type: 'text', name: 'run_kind' })
  runKind!: string

  @Column({ type: 'text', name: 'parameters' })
  parameters!: string

  @Column({ type: 'text', name: 'metrics' })
  metrics!: string

  @Column({ type: 'text', name: 'equity_unit' })
  equityUnit!: string

  @Column({ type: 'text', name: 'equity_curve' })
  equityCurve!: string

  @Column({ type: 'text', name: 'trades' })
  trades!: string

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string
}
