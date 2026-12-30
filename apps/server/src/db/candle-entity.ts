import { Entity, Index, PrimaryGeneratedColumn, Column } from "typeorm"

@Entity("candle")
@Index(
  "idx_candle_symbol_id_timeframe_source_time_ms",
  ["symbolId", "timeframe", "source", "timeMs"],
  { unique: true },
)
@Index("idx_candle_symbol_id_timeframe_time_ms", ["symbolId", "timeframe", "timeMs"])
export class CandleEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "text", name: "symbol_id" })
  symbolId!: string

  @Column({ type: "text", name: "timeframe" })
  timeframe!: string

  @Column({ type: "text", name: "source" })
  source!: string

  @Column({ type: "integer", name: "time_ms" })
  timeMs!: number

  @Column({ type: "real", name: "open" })
  open!: number

  @Column({ type: "real", name: "high" })
  high!: number

  @Column({ type: "real", name: "low" })
  low!: number

  @Column({ type: "real", name: "close" })
  close!: number

  @Column({ type: "real", name: "volume" })
  volume!: number

  @Column({ type: "text", name: "created_at" })
  createdAt!: string
}
