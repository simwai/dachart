import "reflect-metadata"

import { DataSource } from "typeorm"

import {
  AlertTriggerEntity,
  ApiTokenEntity,
  CandleEntity,
  DrawingEntity,
  FundingRateEntity,
  LayoutEntity,
  FeedbackEntity,
  LayoutShareEntity,
  PasswordResetTokenEntity,
  PendingViewEntity,
  PriceAlertEntity,
  RefreshSessionEntity,
  ResultPackageEntity,
  RoadmapVoteEntity,
  ScriptEntity,
  ScriptAlertEntity,
  ScriptAlertTriggerEntity,
  ScriptGrantEntity,
  SeriesPlotEntity,
  ShareSnapshotEntity,
  UserEntity,
  WatchlistItemEntity,
} from "./entities.js"
import { InitialSchema1797984000000 } from "./migrations/1797984000000-InitialSchema.js"
import { RefreshSession1798070400000 } from "./migrations/1798070400000-RefreshSession.js"
import { McpIntegration1798156800000 } from "./migrations/1798156800000-McpIntegration.js"
import { ResultUniverse1798243200000 } from "./migrations/1798243200000-ResultUniverse.js"
import { FundingRate1798329600000 } from "./migrations/1798329600000-FundingRate.js"
import { PriceAlerts1798416000000 } from "./migrations/1798416000000-PriceAlerts.js"
import { LayoutShares1798502400000 } from "./migrations/1798502400000-LayoutShares.js"
import { AuthFeedback1798588800000 } from "./migrations/1798588800000-AuthFeedback.js"
import { ScriptAlerts1798675200000 } from "./migrations/1798675200000-ScriptAlerts.js"
import { RoadmapVotes1798761600000 } from "./migrations/1798761600000-RoadmapVotes.js"

export type Database = DataSource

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
]

export function createDatabase(dbUrl: string): Database {
  return new DataSource({
    type: "better-sqlite3",
    database: dbUrl.startsWith("file:") ? dbUrl.slice("file:".length) : dbUrl,
    entities: ENTITIES,
    migrations: MIGRATIONS,
    migrationsRun: true,
    synchronize: false,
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
