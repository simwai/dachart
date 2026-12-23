ALTER TABLE `drawing` RENAME COLUMN `user_id` TO `fk_user_id`;--> statement-breakpoint
ALTER TABLE `drawing` RENAME COLUMN `layout_id` TO `fk_layout_id`;--> statement-breakpoint
ALTER TABLE `layout` RENAME COLUMN `user_id` TO `fk_user_id`;--> statement-breakpoint
ALTER TABLE `script` RENAME COLUMN `user_id` TO `fk_user_id`;--> statement-breakpoint
ALTER TABLE `watchlist_item` RENAME COLUMN `user_id` TO `fk_user_id`;--> statement-breakpoint
DROP INDEX `idx_drawing_user_id`;--> statement-breakpoint
CREATE INDEX `idx_drawing_fk_user_id` ON `drawing` (`fk_user_id`);--> statement-breakpoint
DROP INDEX `idx_drawing_layout_id`;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_drawing_fk_layout_id` ON `drawing` (`fk_layout_id`);--> statement-breakpoint
DROP INDEX `idx_layout_user_id`;--> statement-breakpoint
CREATE INDEX `idx_layout_fk_user_id` ON `layout` (`fk_user_id`);--> statement-breakpoint
DROP INDEX `idx_layout_user_id_name`;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_layout_fk_user_id_name` ON `layout` (`fk_user_id`,`name`);--> statement-breakpoint
DROP INDEX `idx_script_user_id`;--> statement-breakpoint
CREATE INDEX `idx_script_fk_user_id` ON `script` (`fk_user_id`);--> statement-breakpoint
DROP INDEX `idx_script_user_id_name`;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_script_fk_user_id_name` ON `script` (`fk_user_id`,`name`);--> statement-breakpoint
DROP INDEX `idx_watchlist_item_user_id`;--> statement-breakpoint
CREATE INDEX `idx_watchlist_item_fk_user_id` ON `watchlist_item` (`fk_user_id`);--> statement-breakpoint
DROP INDEX `idx_watchlist_item_user_id_symbol_id_source`;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_watchlist_item_fk_user_id_symbol_id_source` ON `watchlist_item` (`fk_user_id`,`symbol_id`,`source`);