CREATE TABLE `central_sheets` (
	`id` text PRIMARY KEY NOT NULL,
	`tour` text NOT NULL,
	`div` text NOT NULL,
	`match` text NOT NULL,
	`version` integer NOT NULL,
	`data` text NOT NULL,
	`finalized` integer NOT NULL,
	`actor` text NOT NULL,
	`request_id` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `drive_connections` (
	`tour` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`token` text NOT NULL,
	`folder` text DEFAULT '' NOT NULL,
	`folder_name` text DEFAULT '' NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `drive_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`tour` text NOT NULL,
	`sheet_id` text NOT NULL,
	`version` integer NOT NULL,
	`data` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt` integer DEFAULT 0 NOT NULL,
	`lease_until` integer DEFAULT 0 NOT NULL,
	`lease_id` text DEFAULT '' NOT NULL,
	`file_id` text DEFAULT '' NOT NULL,
	`folder` text NOT NULL,
	`owner` text NOT NULL,
	`error` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `drive_jobs_pending_idx` ON `drive_jobs` (`status`,`next_attempt`);--> statement-breakpoint
CREATE TABLE `drive_oauth` (
	`id` text PRIMARY KEY NOT NULL,
	`tour` text NOT NULL,
	`owner` text NOT NULL,
	`verifier` text NOT NULL,
	`cookie_hash` text NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sheet_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`tour` text NOT NULL,
	`div` text NOT NULL,
	`match` text NOT NULL,
	`email` text NOT NULL,
	`created_by` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `sheet_assignment_email_idx` ON `sheet_assignments` (`email`,`tour`);--> statement-breakpoint
CREATE TABLE `sheet_history` (
	`request_id` text PRIMARY KEY NOT NULL,
	`sheet_id` text NOT NULL,
	`version` integer NOT NULL,
	`actor` text NOT NULL,
	`data` text NOT NULL,
	`finalized` integer NOT NULL,
	`created_at` text NOT NULL
);
