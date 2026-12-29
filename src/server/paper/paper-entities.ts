import { Column, Entity, Index, PrimaryGeneratedColumn } from "typeorm"

/**
 * The paper service's own tables. They live in the paper database, not
 * the API's: the service owns its accounts end to end, and the API
 * process never writes execution state.
 */
@Entity("paper_instance")
@Index("idx_paper_instance_fk_user_id", ["userId"])
@Index("idx_paper_instance_status", ["status"])
export class PaperInstanceEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "text", name: "name" })
  name!: string

  @Column({ type: "integer", name: "fk_script_id" })
  scriptId!: number

  // Snapshotted at creation: editing the saved script afterwards must
  // never mutate a running instance's strategy.
  @Column({ type: "text", name: "source_snapshot" })
  sourceSnapshot!: string

  @Column({ type: "text", name: "source" })
  source!: string

  @Column({ type: "text", name: "symbol_id" })
  symbolId!: string

  @Column({ type: "text", name: "timeframe" })
  timeframe!: string

  @Column({ type: "text", name: "inputs" })
  inputs!: string

  @Column({ type: "text", name: "properties" })
  properties!: string

  @Column({ type: "text", name: "adapter_kind" })
  adapterKind!: string

  @Column({ type: "text", name: "status" })
  status!: string

  @Column({ type: "real", name: "capital" })
  capital!: number

  @Column({ type: "text", name: "currency" })
  currency!: string

  @Column({ type: "real", name: "cash" })
  cash!: number

  // The instance's own booked position as JSON (PaperPosition plus its
  // entry intent id), null while flat. The strategy's would-be position
  // is kept separately: the two must never be confused in the UI.
  @Column({ type: "text", name: "position_json", nullable: true })
  positionJson!: string | null

  @Column({ type: "text", name: "strategy_position_json", nullable: true })
  strategyPositionJson!: string | null

  @Column({ type: "boolean", name: "funding_incomplete" })
  fundingIncomplete!: boolean

  @Column({ type: "integer", name: "last_evaluated_bar_ms", nullable: true })
  lastEvaluatedBarMs!: number | null

  // The bar watermark at first start: only trades entering after it
  // are ever booked, so warmup history can never become fills.
  @Column({ type: "integer", name: "started_bar_ms", nullable: true })
  startedBarMs!: number | null

  @Column({ type: "integer", name: "warmup_bars" })
  warmupBars!: number

  @Column({ type: "text", name: "last_error", nullable: true })
  lastError!: string | null

  @Column({ type: "text", name: "last_evaluated_at", nullable: true })
  lastEvaluatedAt!: string | null

  @Column({ type: "text", name: "created_at" })
  createdAt!: string

  @Column({ type: "text", name: "started_at", nullable: true })
  startedAt!: string | null

  @Column({ type: "text", name: "stopped_at", nullable: true })
  stoppedAt!: string | null

  @Column({ type: "text", name: "updated_at" })
  updatedAt!: string
}

@Entity("paper_trade")
@Index("idx_paper_trade_fk_paper_instance_id", ["instanceId"])
@Index("idx_paper_trade_instance_intent", ["instanceId", "intentId"], { unique: true })
export class PaperTradeEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "text", name: "fk_paper_instance_id" })
  instanceId!: string

  @Column({ type: "text", name: "engine_trade_id" })
  engineTradeId!: string

  // The exit leg's intent id; together with the instance it is the
  // idempotency key that makes a re-delivered evaluation a no-op.
  @Column({ type: "text", name: "intent_id" })
  intentId!: string

  @Column({ type: "text", name: "direction" })
  direction!: string

  @Column({ type: "integer", name: "entry_time_ms" })
  entryTimeMs!: number

  @Column({ type: "integer", name: "exit_time_ms" })
  exitTimeMs!: number

  @Column({ type: "real", name: "entry_price" })
  entryPrice!: number

  @Column({ type: "real", name: "exit_price" })
  exitPrice!: number

  @Column({ type: "real", name: "qty" })
  qty!: number

  /** Net of commission: the engine's trade P&L carries it inside. */
  @Column({ type: "real", name: "pnl" })
  pnl!: number

  // Null, not zero: the engine does not break commission out of its
  // trade P&L, so a per-trade fee figure does not exist to report.
  @Column({ type: "real", name: "fee_total", nullable: true })
  feeTotal!: number | null

  @Column({ type: "real", name: "funding_total", nullable: true })
  fundingTotal!: number | null

  @Column({ type: "text", name: "created_at" })
  createdAt!: string
}

@Entity("paper_funding")
@Index("idx_paper_funding_fk_paper_instance_id", ["instanceId"])
@Index("idx_paper_funding_instance_settled", ["instanceId", "settledAtMs"], { unique: true })
export class PaperFundingEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "text", name: "fk_paper_instance_id" })
  instanceId!: string

  // Null while the position that earned the settlement is still open;
  // backfilled with the trade id when the trade closes.
  @Column({ type: "integer", name: "fk_paper_trade_id", nullable: true })
  tradeId!: number | null

  @Column({ type: "integer", name: "settled_at_ms" })
  settledAtMs!: number

  @Column({ type: "real", name: "rate" })
  rate!: number

  @Column({ type: "real", name: "price" })
  price!: number

  // Null marks an uncovered settlement: the amount is unknown, and an
  // unknown cost is reported as unknown, never zero-filled.
  @Column({ type: "real", name: "amount", nullable: true })
  amount!: number | null

  @Column({ type: "text", name: "created_at" })
  createdAt!: string
}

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

@Entity("paper_event")
@Index("idx_paper_event_fk_paper_instance_id", ["instanceId"])
export class PaperEventEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "text", name: "fk_paper_instance_id" })
  instanceId!: string

  @Column({ type: "text", name: "type" })
  type!: string

  @Column({ type: "text", name: "detail" })
  detail!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string
}
