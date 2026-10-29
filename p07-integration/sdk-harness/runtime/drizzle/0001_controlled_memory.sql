CREATE TABLE `gpt_p31_approvals` (
	`id` text PRIMARY KEY NOT NULL,
	`proposal_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`project_id` text NOT NULL,
	`content_hash` text NOT NULL,
	`base_revision` integer NOT NULL,
	`epoch` text NOT NULL,
	`session_hash` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text,
	`request_id` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gpt_p31_approvals_proposal_id_unique` ON `gpt_p31_approvals` (`proposal_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `gpt_p31_approvals_request_id_unique` ON `gpt_p31_approvals` (`request_id`);--> statement-breakpoint
CREATE TABLE `gpt_p31_changes` (
	`id` text PRIMARY KEY NOT NULL,
	`proposal_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`project_id` text NOT NULL,
	`memory_id` text NOT NULL,
	`content_hash` text NOT NULL,
	`base_revision` integer NOT NULL,
	`revision` integer NOT NULL,
	`memory_revision` integer NOT NULL,
	`idempotency_key` text NOT NULL,
	`request_id` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gpt_p31_changes_proposal_id_unique` ON `gpt_p31_changes` (`proposal_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `gpt_p31_changes_request_id_unique` ON `gpt_p31_changes` (`request_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `gpt_p31_commit_key` ON `gpt_p31_changes` (`actor_id`,`project_id`,`idempotency_key`);--> statement-breakpoint
CREATE TABLE `gpt_p31_csrf` (
	`session_hash` text PRIMARY KEY NOT NULL,
	`form_hash` text NOT NULL,
	`actor_id` text NOT NULL,
	`project_id` text NOT NULL,
	`proposal_id` text NOT NULL,
	`content_hash` text NOT NULL,
	`base_revision` integer NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text
);
--> statement-breakpoint
CREATE TABLE `gpt_p31_epochs` (
	`project_id` text PRIMARY KEY NOT NULL,
	`epoch` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `gpt_p31_memory_heads` (
	`project_id` text NOT NULL,
	`memory_id` text NOT NULL,
	`revision` integer NOT NULL,
	PRIMARY KEY(`project_id`, `memory_id`)
);
--> statement-breakpoint
CREATE TABLE `gpt_p31_memory_revisions` (
	`project_id` text NOT NULL,
	`memory_id` text NOT NULL,
	`revision` integer NOT NULL,
	`project_revision` integer NOT NULL,
	`record` text NOT NULL,
	`content_hash` text NOT NULL,
	`actor_id` text NOT NULL,
	`created_at` text NOT NULL,
	`rollback_of` integer,
	PRIMARY KEY(`project_id`, `memory_id`, `revision`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gpt_p31_revision_order` ON `gpt_p31_memory_revisions` (`project_id`,`memory_id`,`project_revision`);--> statement-breakpoint
CREATE TABLE `gpt_p31_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text NOT NULL,
	`project_id` text NOT NULL,
	`memory_id` text NOT NULL,
	`base_revision` integer NOT NULL,
	`base_memory_revision` integer NOT NULL,
	`record` text NOT NULL,
	`content_hash` text NOT NULL,
	`request_hash` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`rollback_of` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gpt_p31_prepare_key` ON `gpt_p31_proposals` (`actor_id`,`project_id`,`idempotency_key`);--> statement-breakpoint
CREATE TABLE `gpt_p31_source_heads` (
	`project_id` text NOT NULL,
	`source_id` text NOT NULL,
	`revision` integer NOT NULL,
	`content_hash` text NOT NULL,
	PRIMARY KEY(`project_id`, `source_id`)
);
--> statement-breakpoint
CREATE TABLE `gpt_p31_source_revisions` (
	`project_id` text NOT NULL,
	`source_id` text NOT NULL,
	`revision` integer NOT NULL,
	`record` text NOT NULL,
	`content_hash` text NOT NULL,
	PRIMARY KEY(`project_id`, `source_id`, `revision`)
);
--> statement-breakpoint
CREATE TABLE `gpt_p31_state` (
	`project_id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`revision` integer NOT NULL,
	`seed_snapshot_id` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `gpt_p2_projects`(`id`) ON UPDATE no action ON DELETE no action
);

--> statement-breakpoint
CREATE TRIGGER p31_sources_no_update BEFORE UPDATE ON gpt_p31_source_revisions BEGIN SELECT RAISE(ABORT,'immutable_source_revision'); END;
--> statement-breakpoint
CREATE TRIGGER p31_sources_no_delete BEFORE DELETE ON gpt_p31_source_revisions BEGIN SELECT RAISE(ABORT,'immutable_source_revision'); END;
--> statement-breakpoint
CREATE TRIGGER p31_memories_no_update BEFORE UPDATE ON gpt_p31_memory_revisions BEGIN SELECT RAISE(ABORT,'immutable_memory_revision'); END;
--> statement-breakpoint
CREATE TRIGGER p31_memories_no_delete BEFORE DELETE ON gpt_p31_memory_revisions BEGIN SELECT RAISE(ABORT,'immutable_memory_revision'); END;
--> statement-breakpoint
CREATE TRIGGER p31_proposals_no_update BEFORE UPDATE ON gpt_p31_proposals BEGIN SELECT RAISE(ABORT,'immutable_proposal'); END;
--> statement-breakpoint
CREATE TRIGGER p31_proposals_no_delete BEFORE DELETE ON gpt_p31_proposals BEGIN SELECT RAISE(ABORT,'immutable_proposal'); END;
--> statement-breakpoint
CREATE TRIGGER p31_changes_no_update BEFORE UPDATE ON gpt_p31_changes BEGIN SELECT RAISE(ABORT,'immutable_change'); END;
--> statement-breakpoint
CREATE TRIGGER p31_changes_no_delete BEFORE DELETE ON gpt_p31_changes BEGIN SELECT RAISE(ABORT,'immutable_change'); END;
--> statement-breakpoint
CREATE TRIGGER p31_approval_gate BEFORE INSERT ON gpt_p31_approvals BEGIN
 SELECT CASE WHEN NOT EXISTS(
  SELECT 1 FROM gpt_p31_csrf c JOIN gpt_p31_proposals p ON p.id=c.proposal_id
  JOIN gpt_p31_state s ON s.project_id=p.project_id JOIN gpt_p31_epochs e ON e.project_id=p.project_id
  WHERE c.session_hash=NEW.session_hash AND c.used_at IS NULL AND julianday(c.expires_at)>julianday('now')
   AND c.actor_id=NEW.actor_id AND c.project_id=NEW.project_id AND c.proposal_id=NEW.proposal_id
   AND c.content_hash=NEW.content_hash AND c.base_revision=NEW.base_revision
   AND p.actor_id=NEW.actor_id AND p.content_hash=NEW.content_hash AND p.base_revision=NEW.base_revision
   AND julianday(p.expires_at)>julianday('now') AND julianday(NEW.expires_at)<=julianday(p.expires_at)
   AND s.owner_id=NEW.actor_id AND s.revision=NEW.base_revision AND e.epoch=NEW.epoch
 ) THEN RAISE(ABORT,'approval_binding_or_expiry') END;
END;
--> statement-breakpoint
CREATE TRIGGER p31_approval_created AFTER INSERT ON gpt_p31_approvals BEGIN
 UPDATE gpt_p31_csrf SET used_at=NEW.created_at WHERE session_hash=NEW.session_hash;
 INSERT INTO gpt_p2_audit VALUES(NEW.request_id,NEW.actor_id,NEW.project_id,'memory_save.approve','ok',NEW.created_at);
END;
--> statement-breakpoint
CREATE TRIGGER p31_commit_gate BEFORE INSERT ON gpt_p31_changes BEGIN
 SELECT CASE WHEN NOT EXISTS(
  SELECT 1 FROM gpt_p31_proposals p JOIN gpt_p31_approvals a ON a.proposal_id=p.id
  JOIN gpt_p31_state s ON s.project_id=p.project_id JOIN gpt_p31_epochs e ON e.project_id=p.project_id
  WHERE p.id=NEW.proposal_id AND p.actor_id=NEW.actor_id AND p.project_id=NEW.project_id AND p.memory_id=NEW.memory_id
   AND p.content_hash=NEW.content_hash AND p.base_revision=NEW.base_revision
   AND a.actor_id=NEW.actor_id AND a.project_id=NEW.project_id AND a.content_hash=p.content_hash AND a.base_revision=p.base_revision
   AND a.used_at IS NULL AND julianday(a.expires_at)>julianday('now') AND julianday(p.expires_at)>julianday('now')
   AND a.epoch=e.epoch AND s.owner_id=NEW.actor_id AND s.revision=p.base_revision AND COALESCE(json_extract(p.record,'$.preflight'),0)=0
   AND NEW.revision=p.base_revision+1 AND NEW.memory_revision=p.base_memory_revision+1
   AND COALESCE((SELECT h.revision FROM gpt_p31_memory_heads h WHERE h.project_id=p.project_id AND h.memory_id=p.memory_id),0)=p.base_memory_revision
 ) THEN RAISE(ABORT,'commit_approval_or_stale_revision') END;
 SELECT CASE WHEN EXISTS(
  SELECT 1 FROM gpt_p31_proposals p,json_each(p.record,'$.source_pins') j
  LEFT JOIN gpt_p31_source_heads h ON h.project_id=p.project_id AND h.source_id=json_extract(j.value,'$.id')
  WHERE p.id=NEW.proposal_id AND (h.source_id IS NULL OR h.revision<>json_extract(j.value,'$.revision') OR h.content_hash<>json_extract(j.value,'$.hash'))
 ) THEN RAISE(ABORT,'source_revision_changed') END;
END;
--> statement-breakpoint
CREATE TRIGGER p31_commit_apply AFTER INSERT ON gpt_p31_changes BEGIN
 INSERT INTO gpt_p31_memory_revisions(project_id,memory_id,revision,project_revision,record,content_hash,actor_id,created_at,rollback_of)
  SELECT NEW.project_id,NEW.memory_id,NEW.memory_revision,NEW.revision,p.record,p.content_hash,NEW.actor_id,NEW.created_at,p.rollback_of FROM gpt_p31_proposals p WHERE p.id=NEW.proposal_id;
 INSERT INTO gpt_p31_memory_heads(project_id,memory_id,revision) VALUES(NEW.project_id,NEW.memory_id,NEW.memory_revision)
  ON CONFLICT(project_id,memory_id) DO UPDATE SET revision=excluded.revision;
 UPDATE gpt_p31_state SET revision=NEW.revision WHERE project_id=NEW.project_id;
 UPDATE gpt_p31_approvals SET used_at=NEW.created_at WHERE proposal_id=NEW.proposal_id;
 INSERT INTO gpt_p2_audit VALUES(NEW.request_id,NEW.actor_id,NEW.project_id,'memory_save.commit','ok',NEW.created_at);
END;
