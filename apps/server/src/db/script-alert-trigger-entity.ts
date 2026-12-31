import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

@Entity('script_alert_trigger')
@Index('idx_script_alert_trigger_fk_script_alert_id', ['scriptAlertId'])
export class ScriptAlertTriggerEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_script_alert_id' })
  scriptAlertId!: number

  @Column({ type: 'integer', name: 'bar_time_ms' })
  barTimeMs!: number

  @Column({ type: 'text', name: 'title' })
  title!: string

  @Column({ type: 'text', name: 'message' })
  message!: string

  @Column({ type: 'real', name: 'price' })
  price!: number

  @Column({ type: 'text', name: 'triggered_at' })
  triggeredAt!: string
}
