// libsql database client + Drizzle handle.
// Local development uses a SQLite file; the same client targets Turso when
// hosted (SPEC: Drizzle + libsql).

import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";

import * as schema from "./schema.js";

export type Database = LibSQLDatabase<typeof schema>;

export function createDatabase(dbUrl: string): Database {
  const client = createClient({ url: dbUrl });
  return drizzle(client, { schema });
}

/** Current time as TEXT Unix epoch seconds (STACK-database timestamp rule). */
export function epochSecondsNow(): string {
  return String(Math.floor(Date.now() / 1000));
}
