CREATE TABLE `gpt_p2_audit` (
	`request_id` text PRIMARY KEY NOT NULL,
	`actor_id` text,
	`project_id` text,
	`event` text NOT NULL,
	`outcome` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `gpt_p2_audit_actor_time` ON `gpt_p2_audit` (`actor_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `gpt_p2_projects` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`snapshot_id` text NOT NULL,
	FOREIGN KEY (`snapshot_id`) REFERENCES `gpt_p2_snapshots`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `gpt_p2_projects_owner` ON `gpt_p2_projects` (`owner_id`);--> statement-breakpoint
CREATE TABLE `gpt_p2_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`record` text NOT NULL,
	`file_hash` text NOT NULL,
	`imported_at` text NOT NULL
);
