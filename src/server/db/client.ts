import "reflect-metadata"

import { DataSource } from "typeorm"

import {
  CandleEntity,
  DrawingEntity,
  LayoutEntity,
  ScriptEntity,
  UserEntity,
  WatchlistItemEntity,
} from "./entities.js"
import { InitialSchema1797984000000 } from "./migrations/1797984000000-InitialSchema.js"

export type Database = DataSource

const ENTITIES = [
  UserEntity,
  CandleEntity,
  LayoutEntity,
  DrawingEntity,
  WatchlistItemEntity,
  ScriptEntity,
]

const MIGRATIONS = [InitialSchema1797984000000]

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
