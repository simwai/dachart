CREATE TABLE `candle` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`symbol_id` text NOT NULL,
	`timeframe` text NOT NULL,
	`source` text NOT NULL,
	`time_ms` integer NOT NULL,
	`open` real NOT NULL,
	`high` real NOT NULL,
	`low` real NOT NULL,
	`close` real NOT NULL,
	`volume` real NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_candle_symbol_id_timeframe_source_time_ms` ON `candle` (`symbol_id`,`timeframe`,`source`,`time_ms`);--> statement-breakpoint
CREATE INDEX `idx_candle_symbol_id_timeframe_time_ms` ON `candle` (`symbol_id`,`timeframe`,`time_ms`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_user_email` ON `user` (`email`);