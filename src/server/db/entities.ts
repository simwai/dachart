// The entities carry columns and indexes only; the foreign key constraints
// are created by the initial migration, so a migrated database and one
// described by these entities agree column for column.
import { Column, Entity, Index, PrimaryGeneratedColumn } from "typeorm"

@Entity("user")
@Index("idx_user_email", ["email"], { unique: true })
export class UserEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "text", name: "email" })
  email!: string

  @Column({ type: "text", name: "password_hash" })
  passwordHash!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string

  @Column({ type: "text", name: "updated_at" })
  updatedAt!: string
}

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

@Entity("layout")
@Index("idx_layout_fk_user_id", ["userId"])
@Index("idx_layout_fk_user_id_name", ["userId", "name"], { unique: true })
export class LayoutEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "text", name: "name" })
  name!: string

  @Column({ type: "text", name: "state" })
  state!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string

  @Column({ type: "text", name: "updated_at" })
  updatedAt!: string
}

@Entity("drawing")
@Index("idx_drawing_fk_user_id", ["userId"])
@Index("idx_drawing_fk_layout_id", ["layoutId"], { unique: true })
export class DrawingEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "integer", name: "fk_layout_id" })
  layoutId!: number

  @Column({ type: "text", name: "state" })
  state!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string

  @Column({ type: "text", name: "updated_at" })
  updatedAt!: string
}

@Entity("watchlist_item")
@Index("idx_watchlist_item_fk_user_id", ["userId"])
@Index("idx_watchlist_item_fk_user_id_symbol_id_source", ["userId", "symbolId", "source"], {
  unique: true,
})
export class WatchlistItemEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "text", name: "symbol_id" })
  symbolId!: string

  @Column({ type: "text", name: "source" })
  source!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string
}

@Entity("script")
@Index("idx_script_fk_user_id", ["userId"])
@Index("idx_script_fk_user_id_name", ["userId", "name"], { unique: true })
export class ScriptEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "text", name: "name" })
  name!: string

  @Column({ type: "text", name: "source" })
  source!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string

  @Column({ type: "text", name: "updated_at" })
  updatedAt!: string
}
