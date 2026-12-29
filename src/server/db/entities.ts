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

@Entity("refresh_session")
@Index("idx_refresh_session_fk_user_id", ["userId"])
@Index("idx_refresh_session_token_hash", ["tokenHash"], { unique: true })
export class RefreshSessionEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "text", name: "token_hash" })
  tokenHash!: string

  @Column({ type: "text", name: "expires_at" })
  expiresAt!: string

  @Column({ type: "text", name: "revoked_at", nullable: true })
  revokedAt!: string | null

  @Column({ type: "integer", name: "fk_replaced_by_id", nullable: true })
  replacedById!: number | null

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

@Entity("api_token")
@Index("idx_api_token_fk_user_id", ["userId"])
@Index("idx_api_token_token_hash", ["tokenHash"], { unique: true })
export class ApiTokenEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "text", name: "name" })
  name!: string

  @Column({ type: "text", name: "token_hash" })
  tokenHash!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string

  @Column({ type: "text", name: "last_used_at", nullable: true })
  lastUsedAt!: string | null

  @Column({ type: "text", name: "revoked_at", nullable: true })
  revokedAt!: string | null
}

@Entity("result_package")
@Index("idx_result_package_fk_user_id", ["userId"])
export class ResultPackageEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "text", name: "title" })
  title!: string

  @Column({ type: "text", name: "strategy_name" })
  strategyName!: string

  @Column({ type: "text", name: "symbol_id" })
  symbolId!: string

  @Column({ type: "text", name: "source" })
  source!: string

  @Column({ type: "text", name: "timeframe" })
  timeframe!: string

  @Column({ type: "text", name: "fidelity_label" })
  fidelityLabel!: string

  @Column({ type: "text", name: "fill_model" })
  fillModel!: string

  @Column({ type: "text", name: "universe", nullable: true })
  universe!: string | null

  @Column({ type: "text", name: "run_kind" })
  runKind!: string

  @Column({ type: "text", name: "parameters" })
  parameters!: string

  @Column({ type: "text", name: "metrics" })
  metrics!: string

  @Column({ type: "text", name: "equity_unit" })
  equityUnit!: string

  @Column({ type: "text", name: "equity_curve" })
  equityCurve!: string

  @Column({ type: "text", name: "trades" })
  trades!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string
}

@Entity("series_plot")
@Index("idx_series_plot_fk_user_id", ["userId"])
@Index("idx_series_plot_fk_result_package_id", ["resultPackageId"])
export class SeriesPlotEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "integer", name: "fk_result_package_id", nullable: true })
  resultPackageId!: number | null

  @Column({ type: "text", name: "title" })
  title!: string

  @Column({ type: "text", name: "symbol_id" })
  symbolId!: string

  @Column({ type: "text", name: "source" })
  source!: string

  @Column({ type: "text", name: "timeframe" })
  timeframe!: string

  @Column({ type: "text", name: "placement" })
  placement!: string

  @Column({ type: "text", name: "payload" })
  payload!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string
}

@Entity("pending_view")
@Index("idx_pending_view_fk_user_id", ["userId"])
export class PendingViewEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "text", name: "symbol_id" })
  symbolId!: string

  @Column({ type: "text", name: "source" })
  source!: string

  @Column({ type: "text", name: "timeframe" })
  timeframe!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string

  @Column({ type: "text", name: "consumed_at", nullable: true })
  consumedAt!: string | null
}

@Entity("price_alert")
@Index("idx_price_alert_fk_user_id", ["userId"])
export class PriceAlertEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "text", name: "symbol_id" })
  symbolId!: string

  @Column({ type: "text", name: "timeframe" })
  timeframe!: string

  @Column({ type: "text", name: "condition" })
  condition!: string

  @Column({ type: "real", name: "level" })
  level!: number

  @Column({ type: "boolean", name: "is_active" })
  isActive!: boolean

  @Column({ type: "text", name: "created_at" })
  createdAt!: string

  @Column({ type: "text", name: "updated_at" })
  updatedAt!: string

  @Column({ type: "text", name: "last_triggered_at", nullable: true })
  lastTriggeredAt!: string | null
}

@Entity("alert_trigger")
@Index("idx_alert_trigger_fk_alert_id", ["alertId"])
export class AlertTriggerEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_alert_id" })
  alertId!: number

  @Column({ type: "text", name: "triggered_at" })
  triggeredAt!: string

  @Column({ type: "real", name: "price" })
  price!: number
}

@Entity("script_alert")
@Index("idx_script_alert_fk_user_id", ["userId"])
@Index("idx_script_alert_fk_script_id", ["scriptId"])
export class ScriptAlertEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "integer", name: "fk_script_id" })
  scriptId!: number

  @Column({ type: "text", name: "symbol_id" })
  symbolId!: string

  @Column({ type: "text", name: "timeframe" })
  timeframe!: string

  @Column({ type: "text", name: "condition_title" })
  conditionTitle!: string

  @Column({ type: "boolean", name: "is_active" })
  isActive!: boolean

  @Column({ type: "integer", name: "last_evaluated_bar_ms", nullable: true })
  lastEvaluatedBarMs!: number | null

  @Column({ type: "text", name: "created_at" })
  createdAt!: string

  @Column({ type: "text", name: "updated_at" })
  updatedAt!: string

  @Column({ type: "text", name: "last_triggered_at", nullable: true })
  lastTriggeredAt!: string | null
}

@Entity("script_alert_trigger")
@Index("idx_script_alert_trigger_fk_script_alert_id", ["scriptAlertId"])
export class ScriptAlertTriggerEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_script_alert_id" })
  scriptAlertId!: number

  @Column({ type: "integer", name: "bar_time_ms" })
  barTimeMs!: number

  @Column({ type: "text", name: "title" })
  title!: string

  @Column({ type: "text", name: "message" })
  message!: string

  @Column({ type: "real", name: "price" })
  price!: number

  @Column({ type: "text", name: "triggered_at" })
  triggeredAt!: string
}

@Entity("layout_share")
@Index("idx_layout_share_fk_layout_id", ["layoutId"])
@Index("idx_layout_share_fk_user_id", ["userId"])
@Index("idx_layout_share_token_hash", ["tokenHash"], { unique: true })
export class LayoutShareEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_layout_id" })
  layoutId!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "text", name: "token_hash" })
  tokenHash!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string

  @Column({ type: "text", name: "revoked_at", nullable: true })
  revokedAt!: string | null
}

@Entity("share_snapshot")
@Index("idx_share_snapshot_fk_layout_id", ["layoutId"], { unique: true })
export class ShareSnapshotEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_layout_id" })
  layoutId!: number

  @Column({ type: "integer", name: "fk_published_by_user_id" })
  publishedByUserId!: number

  @Column({ type: "text", name: "payload" })
  payload!: string

  @Column({ type: "text", name: "published_at" })
  publishedAt!: string
}

@Entity("script_grant")
@Index("idx_script_grant_fk_script_id", ["scriptId"])
@Index("idx_script_grant_fk_grantee_user_id", ["granteeUserId"])
export class ScriptGrantEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_script_id" })
  scriptId!: number

  @Column({ type: "integer", name: "fk_owner_user_id" })
  ownerUserId!: number

  @Column({ type: "integer", name: "fk_grantee_user_id" })
  granteeUserId!: number

  @Column({ type: "text", name: "level" })
  level!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string

  @Column({ type: "text", name: "revoked_at", nullable: true })
  revokedAt!: string | null
}

@Entity("password_reset_token")
@Index("idx_password_reset_token_fk_user_id", ["userId"])
@Index("idx_password_reset_token_token_hash", ["tokenHash"], { unique: true })
export class PasswordResetTokenEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id" })
  userId!: number

  @Column({ type: "text", name: "token_hash" })
  tokenHash!: string

  @Column({ type: "text", name: "expires_at" })
  expiresAt!: string

  @Column({ type: "text", name: "used_at", nullable: true })
  usedAt!: string | null

  @Column({ type: "text", name: "created_at" })
  createdAt!: string
}

@Entity("feedback")
@Index("idx_feedback_fk_user_id", ["userId"])
export class FeedbackEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "integer", name: "fk_user_id", nullable: true })
  userId!: number | null

  @Column({ type: "text", name: "email", nullable: true })
  email!: string | null

  @Column({ type: "text", name: "category" })
  category!: string

  @Column({ type: "text", name: "message" })
  message!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string
}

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

@Entity("roadmap_vote")
@Index("idx_roadmap_vote_feature_id_voter_key", ["featureId", "voterKey"], { unique: true })
@Index("idx_roadmap_vote_feature_id", ["featureId"])
export class RoadmapVoteEntity {
  @PrimaryGeneratedColumn({ type: "integer" })
  id!: number

  @Column({ type: "text", name: "feature_id" })
  featureId!: string

  // SHA-256 of the browser's random voter id: enough to dedupe one
  // browser per feature, useless for identifying anyone.
  @Column({ type: "text", name: "voter_key" })
  voterKey!: string

  @Column({ type: "text", name: "created_at" })
  createdAt!: string
}
