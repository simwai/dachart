// SQLite database handle: TypeORM over better-sqlite3.
// The server and the tests build their DataSource here. Startup connects
// through migrateDatabase, which runs the pending migrations, so a fresh
// database file reaches the current schema on boot (see main.ts).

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

/**
 * Build the DataSource for a database URL. The URL keeps its historical
 * form: "file:<path>" addresses a SQLite file (a relative path resolves
 * from the working directory); ":memory:" is a throwaway in-memory store.
 */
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

/** Connect the handle; pending migrations run as part of connecting. */
export async function migrateDatabase(db: Database): Promise<void> {
  if (!db.isInitialized) {
    await db.initialize()
  }
}

/** Current time as TEXT Unix epoch seconds (STACK-database timestamp rule). */
export function epochSecondsNow(): string {
  return String(Math.floor(Date.now() / 1000))
}
