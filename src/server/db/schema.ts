// Database schema (STACK-database): singular snake_case tables, single-column
// INTEGER `id` primary keys, type subset INTEGER/TEXT/BOOLEAN/REAL only,
// timestamps as TEXT holding Unix epoch seconds, every foreign key indexed.

import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const user = sqliteTable(
  "user",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("idx_user_email").on(table.email)],
);

export const candle = sqliteTable(
  "candle",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    symbolId: text("symbol_id").notNull(),
    timeframe: text("timeframe").notNull(),
    source: text("source").notNull(),
    timeMs: integer("time_ms").notNull(),
    open: real("open").notNull(),
    high: real("high").notNull(),
    low: real("low").notNull(),
    close: real("close").notNull(),
    volume: real("volume").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("idx_candle_symbol_id_timeframe_source_time_ms").on(
      table.symbolId,
      table.timeframe,
      table.source,
      table.timeMs,
    ),
    index("idx_candle_symbol_id_timeframe_time_ms").on(
      table.symbolId,
      table.timeframe,
      table.timeMs,
    ),
  ],
);

export type UserRow = typeof user.$inferSelect;
export type CandleRow = typeof candle.$inferSelect;
