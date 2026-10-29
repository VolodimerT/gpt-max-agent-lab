CREATE TABLE `gpt_p2_check_receipts` (
	`request_id` text PRIMARY KEY NOT NULL,
	`actor_id` text NOT NULL,
	`project_id` text NOT NULL,
	`event` text NOT NULL,
	`revision` integer NOT NULL,
	`record` text NOT NULL,
	`record_hash` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `gpt_p2_audit`(`request_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `gpt_p2_check_receipts_scope_time` ON `gpt_p2_check_receipts` (`actor_id`,`project_id`,`created_at`);
--> statement-breakpoint
CREATE TRIGGER check_receipt_scope BEFORE INSERT ON gpt_p2_check_receipts BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM gpt_p2_audit a JOIN gpt_p2_projects p ON p.id=a.project_id WHERE a.request_id=NEW.request_id AND a.actor_id=NEW.actor_id AND a.project_id=NEW.project_id AND p.owner_id=NEW.actor_id AND a.event=NEW.event AND a.outcome='ok' AND a.created_at=NEW.created_at) OR NEW.event NOT IN ('release_status','release_status.http','acceptance_check','acceptance_check.http') OR NEW.revision<0 OR length(NEW.record)>16384 OR length(NEW.record_hash)!=64 OR NOT json_valid(NEW.record) OR json_extract(NEW.record,'$.request_id') IS NOT NEW.request_id OR json_extract(NEW.record,'$.actor_id') IS NOT NEW.actor_id OR json_extract(NEW.record,'$.project_id') IS NOT NEW.project_id OR json_extract(NEW.record,'$.revision') IS NOT NEW.revision OR json_extract(NEW.record,'$.created_at') IS NOT NEW.created_at THEN RAISE(ABORT,'check_receipt_scope') END;
END;
--> statement-breakpoint
CREATE TRIGGER check_receipt_no_update BEFORE UPDATE ON gpt_p2_check_receipts BEGIN SELECT RAISE(ABORT,'check_receipt_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER check_receipt_no_delete BEFORE DELETE ON gpt_p2_check_receipts BEGIN SELECT RAISE(ABORT,'check_receipt_immutable'); END;
