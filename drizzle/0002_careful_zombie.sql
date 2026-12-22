CREATE TABLE `script` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`name` text NOT NULL,
	`source` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_script_user_id` ON `script` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_script_user_id_name` ON `script` (`user_id`,`name`);