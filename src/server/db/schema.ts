// Database schema (STACK-database): singular snake_case tables, single-column
// INTEGER `id` primary keys, type subset INTEGER/TEXT/BOOLEAN/REAL only,
// timestamps as TEXT holding Unix epoch seconds, foreign key columns named
// fk_[table]_id and every foreign key indexed as idx_[table]_[columns].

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

export const layout = sqliteTable(
  "layout",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("fk_user_id")
      .notNull()
      .references(() => user.id),
    name: text("name").notNull(),
    /** The layout state as JSON; validated against the shared layout contract. */
    state: text("state").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_layout_fk_user_id").on(table.userId),
    uniqueIndex("idx_layout_fk_user_id_name").on(table.userId, table.name),
  ],
);

export const drawing = sqliteTable(
  "drawing",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("fk_user_id")
      .notNull()
      .references(() => user.id),
    layoutId: integer("fk_layout_id")
      .notNull()
      .references(() => layout.id),
    /** The drawing set as JSON; validated against the shared drawing contract. */
    state: text("state").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_drawing_fk_user_id").on(table.userId),
    uniqueIndex("idx_drawing_fk_layout_id").on(table.layoutId),
  ],
);

export const watchlistItem = sqliteTable(
  "watchlist_item",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("fk_user_id")
      .notNull()
      .references(() => user.id),
    symbolId: text("symbol_id").notNull(),
    source: text("source").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_watchlist_item_fk_user_id").on(table.userId),
    uniqueIndex("idx_watchlist_item_fk_user_id_symbol_id_source").on(
      table.userId,
      table.symbolId,
      table.source,
    ),
  ],
);

export const script = sqliteTable(
  "script",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("fk_user_id")
      .notNull()
      .references(() => user.id),
    name: text("name").notNull(),
    /** The Pine source, stored verbatim; the engine validates it, not the API. */
    source: text("source").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_script_fk_user_id").on(table.userId),
    uniqueIndex("idx_script_fk_user_id_name").on(table.userId, table.name),
  ],
);

export type UserRow = typeof user.$inferSelect;
export type CandleRow = typeof candle.$inferSelect;
export type LayoutRow = typeof layout.$inferSelect;
export type DrawingRow = typeof drawing.$inferSelect;
export type WatchlistItemRow = typeof watchlistItem.$inferSelect;
export type ScriptRow = typeof script.$inferSelect;
