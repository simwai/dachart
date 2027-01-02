import 'reflect-metadata'

import { DataSource } from 'typeorm'

import { AlertTriggerEntity } from './alert-trigger-entity.js'
import { ApiTokenEntity } from './api-token-entity.js'
import { CandleEntity } from './candle-entity.js'
import { DrawingEntity } from './drawing-entity.js'
import { FundingRateEntity } from './funding-rate-entity.js'
import { LayoutEntity } from './layout-entity.js'
import { FeedbackEntity } from './feedback-entity.js'
import { LayoutShareEntity } from './layout-share-entity.js'
import { PasswordResetTokenEntity } from './password-reset-token-entity.js'
import { PendingViewEntity } from './pending-view-entity.js'
import { PriceAlertEntity } from './price-alert-entity.js'
import { RefreshSessionEntity } from './refresh-session-entity.js'
import { ResultPackageEntity } from './result-package-entity.js'
import { RoadmapVoteEntity } from './roadmap-vote-entity.js'
import { DataSourceCredentialEntity } from './data-source-credential-entity.js'
import { ScriptEntity } from './script-entity.js'
import { ScriptAlertEntity } from './script-alert-entity.js'
import { ScriptAlertTriggerEntity } from './script-alert-trigger-entity.js'
import { ScriptGrantEntity } from './script-grant-entity.js'
import { SeriesPlotEntity } from './series-plot-entity.js'
import { ShareSnapshotEntity } from './share-snapshot-entity.js'
import { UserEntity } from './user-entity.js'
import { WatchlistItemEntity } from './watchlist-item-entity.js'
import { CommunityReportEntity } from './community-report-entity.js'
import { PublicationCommentEntity } from './publication-comment-entity.js'
import { PublicationEntity } from './publication-entity.js'
import { PublicationVersionEntity } from './publication-version-entity.js'
import { ScriptBoostEntity } from './script-boost-entity.js'
import { SymbolFollowEntity } from './symbol-follow-entity.js'
import { ParamSetEntity } from './param-set-entity.js'
import { CommunityBestEntity } from './community-best-entity.js'
import { CommunityBestHistoryEntity } from './community-best-history-entity.js'
import { CommunityBestHolderEntity } from './community-best-holder-entity.js'
import { InitialSchema1797984000000 } from './migrations/1797984000000-InitialSchema.js'
import { RefreshSession1798070400000 } from './migrations/1798070400000-RefreshSession.js'
import { McpIntegration1798156800000 } from './migrations/1798156800000-McpIntegration.js'
import { ResultUniverse1798243200000 } from './migrations/1798243200000-ResultUniverse.js'
import { FundingRate1798329600000 } from './migrations/1798329600000-FundingRate.js'
import { PriceAlerts1798416000000 } from './migrations/1798416000000-PriceAlerts.js'
import { LayoutShares1798502400000 } from './migrations/1798502400000-LayoutShares.js'
import { AuthFeedback1798588800000 } from './migrations/1798588800000-AuthFeedback.js'
import { ScriptAlerts1798675200000 } from './migrations/1798675200000-ScriptAlerts.js'
import { RoadmapVotes1798761600000 } from './migrations/1798761600000-RoadmapVotes.js'
import { ScriptKind1798848000000 } from './migrations/1798848000000-ScriptKind.js'
import { DataSourceCredentials1798934400000 } from './migrations/1798934400000-DataSourceCredentials.js'
import { Community1799020800000 } from './migrations/1799020800000-Community.js'
import { PublicationViews1799107200000 } from './migrations/1799107200000-PublicationViews.js'
import { ParamSets1799193600000 } from './migrations/1799193600000-ParamSets.js'
import { ForeignKeyRepair1799280000000 } from './migrations/1799280000000-ForeignKeyRepair.js'
import { CommunityBest1799366400000 } from './migrations/1799366400000-CommunityBest.js'
import { type Database } from './database.type.js'

// The entities carry columns and indexes only; the foreign key constraints
// are created by the migrations (the initial schema, plus the
// 1799280000000 repair for the community, param-set and credential
// tables those migrations originally created without constraints), so
// a migrated database and one described by these entities agree
// column for column.
const ENTITIES = [
  UserEntity,
  RefreshSessionEntity,
  CandleEntity,
  LayoutEntity,
  DrawingEntity,
  WatchlistItemEntity,
  ScriptEntity,
  ApiTokenEntity,
  ResultPackageEntity,
  SeriesPlotEntity,
  PendingViewEntity,
  FundingRateEntity,
  PriceAlertEntity,
  AlertTriggerEntity,
  ScriptAlertEntity,
  ScriptAlertTriggerEntity,
  LayoutShareEntity,
  ShareSnapshotEntity,
  ScriptGrantEntity,
  PasswordResetTokenEntity,
  FeedbackEntity,
  RoadmapVoteEntity,
  DataSourceCredentialEntity,
  PublicationEntity,
  PublicationVersionEntity,
  ScriptBoostEntity,
  PublicationCommentEntity,
  CommunityReportEntity,
  SymbolFollowEntity,
  ParamSetEntity,
  CommunityBestEntity,
  CommunityBestHistoryEntity,
  CommunityBestHolderEntity,
]

const MIGRATIONS = [
  InitialSchema1797984000000,
  RefreshSession1798070400000,
  McpIntegration1798156800000,
  ResultUniverse1798243200000,
  FundingRate1798329600000,
  PriceAlerts1798416000000,
  LayoutShares1798502400000,
  AuthFeedback1798588800000,
  ScriptAlerts1798675200000,
  RoadmapVotes1798761600000,
  ScriptKind1798848000000,
  DataSourceCredentials1798934400000,
  Community1799020800000,
  PublicationViews1799107200000,
  ParamSets1799193600000,
  ForeignKeyRepair1799280000000,
  CommunityBest1799366400000,
]

// Re-exported so tests and tooling that need a DataSource with a
// different migration list (for example a database stopped before a
// repair migration) build it through this module instead of naming
// the driver themselves; client.ts is the one place that does.
export { DataSource } from 'typeorm'

export function createDatabase(dbUrl: string): Database {
  return new DataSource({
    type: 'better-sqlite3',
    database: dbUrl.startsWith('file:') ? dbUrl.slice('file:'.length) : dbUrl,
    entities: ENTITIES,
    migrations: MIGRATIONS,
    migrationsRun: true,
    synchronize: false,
    // SQLite keeps foreign-key enforcement OFF per connection by
    // default: without this pragma the FK constraints the migrations
    // create are documentation, not enforcement. prepareDatabase runs
    // for every connection this DataSource opens, before migrations
    // run, so enforcement covers the server, the TypeORM CLI
    // (data-source.ts builds through this same factory) and tests.
    prepareDatabase: (db: { pragma: (source: string) => unknown }) => {
      db.pragma('foreign_keys = ON')
    },
  })
}

export async function migrateDatabase(db: Database): Promise<void> {
  if (!db.isInitialized) {
    await db.initialize()
  }
}

/** A string, not a number: timestamps are stored as TEXT epoch seconds. */
export function epochSecondsNow(): string {
  return String(Math.floor(Date.now() / 1000))
}
