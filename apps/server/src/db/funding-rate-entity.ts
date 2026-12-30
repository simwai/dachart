import { Entity, Index, PrimaryGeneratedColumn, Column } from "typeorm"

@Entity("funding_rate")
@Index("idx_funding_rate_symbol_id_source_time_ms", ["symbolId", "source", "timeMs"], {
  unique: true,
})
@Index("idx_funding_rate_symbol_id_time_ms", ["symbolId", "timeMs"])
export class FundingRateEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "text", name: "symbol_id" })
  symbolId!: string

  @Column({ type: "text", name: "source" })
  source!: string

  @Column({ type: "integer", name: "time_ms" })
  timeMs!: number

  @Column({ type: "real", name: "rate" })
  rate!: number

  @Column({ type: "text", name: "created_at" })
  createdAt!: string
}
