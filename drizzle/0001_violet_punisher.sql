CREATE TABLE `layout` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`name` text NOT NULL,
	`state` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_layout_user_id` ON `layout` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_layout_user_id_name` ON `layout` (`user_id`,`name`);--> statement-breakpoint
CREATE TABLE `watchlist_item` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`symbol_id` text NOT NULL,
	`source` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_watchlist_item_user_id` ON `watchlist_item` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_watchlist_item_user_id_symbol_id_source` ON `watchlist_item` (`user_id`,`symbol_id`,`source`);