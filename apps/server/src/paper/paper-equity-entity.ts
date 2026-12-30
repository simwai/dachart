import { Entity, Index, PrimaryGeneratedColumn, Column } from "typeorm"

@Entity("paper_equity")
@Index("idx_paper_equity_instance_bar", ["instanceId", "barTimeMs"], { unique: true })
export class PaperEquityEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "text", name: "fk_paper_instance_id" })
  instanceId!: string

  @Column({ type: "integer", name: "bar_time_ms" })
  barTimeMs!: number

  @Column({ type: "real", name: "equity" })
  equity!: number

  @Column({ type: "real", name: "cash" })
  cash!: number

  @Column({ type: "real", name: "open_pnl" })
  openPnl!: number
}
