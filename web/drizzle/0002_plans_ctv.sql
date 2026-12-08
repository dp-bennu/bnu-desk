CREATE TABLE `account_plans` (
	`user_id` text PRIMARY KEY NOT NULL,
	`role` text DEFAULT 'user' NOT NULL,
	`paid_until` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ctv_attempts` (
	`user_id` text PRIMARY KEY NOT NULL,
	`window_start` integer NOT NULL,
	`attempts` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ctv_codes` (
	`tour` text PRIMARY KEY NOT NULL,
	`code_hash` text NOT NULL,
	`generation` integer DEFAULT 1 NOT NULL,
	`enabled` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ctv_codes_code_hash_unique` ON `ctv_codes` (`code_hash`);--> statement-breakpoint
CREATE TABLE `ctv_members` (
	`tour` text NOT NULL,
	`user_id` text NOT NULL,
	`generation` integer NOT NULL,
	PRIMARY KEY(`tour`, `user_id`)
);
--> statement-breakpoint
CREATE TABLE `live_match_state` (
	`tour` text NOT NULL,
	`div` text NOT NULL,
	`match` text NOT NULL,
	`data` text NOT NULL,
	`revision` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`tour`, `div`, `match`)
);
