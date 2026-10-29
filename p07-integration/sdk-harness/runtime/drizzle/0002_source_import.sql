CREATE TABLE `gpt_p33_source_approvals` (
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
CREATE UNIQUE INDEX `gpt_p33_source_approvals_proposal_id_unique` ON `gpt_p33_source_approvals` (`proposal_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `gpt_p33_source_approvals_request_id_unique` ON `gpt_p33_source_approvals` (`request_id`);--> statement-breakpoint
CREATE TABLE `gpt_p33_source_changes` (
	`id` text PRIMARY KEY NOT NULL,
	`proposal_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`project_id` text NOT NULL,
	`content_hash` text NOT NULL,
	`base_revision` integer NOT NULL,
	`revision` integer NOT NULL,
	`idempotency_key` text NOT NULL,
	`request_id` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gpt_p33_source_changes_proposal_id_unique` ON `gpt_p33_source_changes` (`proposal_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `gpt_p33_source_changes_request_id_unique` ON `gpt_p33_source_changes` (`request_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `gpt_p33_source_commit_key` ON `gpt_p33_source_changes` (`actor_id`,`project_id`,`idempotency_key`);--> statement-breakpoint
CREATE TABLE `gpt_p33_source_csrf` (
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
CREATE TABLE `gpt_p33_source_events` (
	`project_id` text NOT NULL,
	`source_id` text NOT NULL,
	`source_revision` integer NOT NULL,
	`project_revision` integer NOT NULL,
	`content_hash` text NOT NULL,
	`change_id` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`project_id`, `source_id`, `source_revision`)
);
--> statement-breakpoint
CREATE TABLE `gpt_p33_source_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text NOT NULL,
	`project_id` text NOT NULL,
	`base_revision` integer NOT NULL,
	`record` text NOT NULL,
	`content_hash` text NOT NULL,
	`request_hash` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gpt_p33_source_prepare_key` ON `gpt_p33_source_proposals` (`actor_id`,`project_id`,`idempotency_key`);
--> statement-breakpoint
CREATE TRIGGER p33_proposals_no_update BEFORE UPDATE ON gpt_p33_source_proposals BEGIN SELECT RAISE(ABORT,'immutable_source_proposal'); END;
--> statement-breakpoint
CREATE TRIGGER p33_proposals_no_delete BEFORE DELETE ON gpt_p33_source_proposals BEGIN SELECT RAISE(ABORT,'immutable_source_proposal'); END;
--> statement-breakpoint
CREATE TRIGGER p33_changes_no_update BEFORE UPDATE ON gpt_p33_source_changes BEGIN SELECT RAISE(ABORT,'immutable_source_change'); END;
--> statement-breakpoint
CREATE TRIGGER p33_changes_no_delete BEFORE DELETE ON gpt_p33_source_changes BEGIN SELECT RAISE(ABORT,'immutable_source_change'); END;
--> statement-breakpoint
CREATE TRIGGER p33_events_no_update BEFORE UPDATE ON gpt_p33_source_events BEGIN SELECT RAISE(ABORT,'immutable_source_event'); END;
--> statement-breakpoint
CREATE TRIGGER p33_events_no_delete BEFORE DELETE ON gpt_p33_source_events BEGIN SELECT RAISE(ABORT,'immutable_source_event'); END;
--> statement-breakpoint
CREATE TRIGGER p33_approval_gate BEFORE INSERT ON gpt_p33_source_approvals BEGIN
 SELECT CASE WHEN NOT EXISTS(
  SELECT 1 FROM gpt_p33_source_csrf c JOIN gpt_p33_source_proposals p ON p.id=c.proposal_id
  JOIN gpt_p31_state s ON s.project_id=p.project_id JOIN gpt_p31_epochs e ON e.project_id=p.project_id
  WHERE c.session_hash=NEW.session_hash AND c.used_at IS NULL AND julianday(c.expires_at)>julianday('now')
   AND c.actor_id=NEW.actor_id AND c.project_id=NEW.project_id AND c.proposal_id=NEW.proposal_id
   AND c.content_hash=NEW.content_hash AND c.base_revision=NEW.base_revision
   AND p.actor_id=NEW.actor_id AND p.project_id=NEW.project_id AND p.content_hash=NEW.content_hash AND p.base_revision=NEW.base_revision
   AND julianday(p.expires_at)>julianday('now') AND julianday(NEW.expires_at)<=julianday(p.expires_at) AND julianday(NEW.expires_at)>julianday('now')
   AND s.owner_id=NEW.actor_id AND s.revision=NEW.base_revision AND e.epoch=NEW.epoch
 ) THEN RAISE(ABORT,'source_approval_binding_or_expiry') END;
END;
--> statement-breakpoint
CREATE TRIGGER p33_approval_created AFTER INSERT ON gpt_p33_source_approvals BEGIN
 UPDATE gpt_p33_source_csrf SET used_at=NEW.created_at WHERE session_hash=NEW.session_hash;
 INSERT INTO gpt_p2_audit VALUES(NEW.request_id,NEW.actor_id,NEW.project_id,'source_import.approve','ok',NEW.created_at);
END;
--> statement-breakpoint
CREATE TRIGGER p33_commit_gate BEFORE INSERT ON gpt_p33_source_changes BEGIN
 SELECT CASE WHEN NOT EXISTS(
  SELECT 1 FROM gpt_p33_source_proposals p JOIN gpt_p33_source_approvals a ON a.proposal_id=p.id
  JOIN gpt_p31_state s ON s.project_id=p.project_id JOIN gpt_p31_epochs e ON e.project_id=p.project_id
  WHERE p.id=NEW.proposal_id AND p.actor_id=NEW.actor_id AND p.project_id=NEW.project_id
   AND p.content_hash=NEW.content_hash AND p.base_revision=NEW.base_revision
   AND a.actor_id=NEW.actor_id AND a.project_id=NEW.project_id AND a.content_hash=p.content_hash AND a.base_revision=p.base_revision
   AND a.used_at IS NULL AND julianday(a.expires_at)>julianday('now') AND julianday(p.expires_at)>julianday('now')
   AND a.epoch=e.epoch AND s.owner_id=NEW.actor_id AND s.revision=p.base_revision AND NEW.revision=p.base_revision+1
   AND json_extract(p.record,'$.format')='gpt-max-source-bundle-v1' AND json_array_length(p.record,'$.sources') BETWEEN 1 AND 10
 ) THEN RAISE(ABORT,'source_commit_approval_or_stale_revision') END;
 SELECT CASE WHEN EXISTS(
  SELECT 1 FROM gpt_p33_source_proposals p,json_each(p.record,'$.sources') j
  LEFT JOIN gpt_p31_source_heads h ON h.project_id=p.project_id AND h.source_id=json_extract(j.value,'$.source_id')
  WHERE p.id=NEW.proposal_id AND (
   COALESCE(h.revision,0)<>json_extract(j.value,'$.base_source_revision')
   OR COALESCE(h.content_hash,'')<>COALESCE(json_extract(j.value,'$.base_source_hash'),'')
   OR json_extract(j.value,'$.source_revision')<>json_extract(j.value,'$.base_source_revision')+1
  )
 ) THEN RAISE(ABORT,'source_head_changed') END;
END;
--> statement-breakpoint
CREATE TRIGGER p33_commit_apply AFTER INSERT ON gpt_p33_source_changes BEGIN
 INSERT INTO gpt_p31_source_revisions(project_id,source_id,revision,record,content_hash)
  SELECT NEW.project_id,json_extract(j.value,'$.source_id'),json_extract(j.value,'$.source_revision'),json_extract(j.value,'$.record'),json_extract(j.value,'$.content_hash')
  FROM gpt_p33_source_proposals p,json_each(p.record,'$.sources') j WHERE p.id=NEW.proposal_id;
 INSERT INTO gpt_p31_source_heads(project_id,source_id,revision,content_hash)
  SELECT NEW.project_id,json_extract(j.value,'$.source_id'),json_extract(j.value,'$.source_revision'),json_extract(j.value,'$.content_hash')
  FROM gpt_p33_source_proposals p,json_each(p.record,'$.sources') j WHERE p.id=NEW.proposal_id
  ON CONFLICT(project_id,source_id) DO UPDATE SET revision=excluded.revision,content_hash=excluded.content_hash;
 INSERT INTO gpt_p33_source_events(project_id,source_id,source_revision,project_revision,content_hash,change_id,created_at)
  SELECT NEW.project_id,json_extract(j.value,'$.source_id'),json_extract(j.value,'$.source_revision'),NEW.revision,json_extract(j.value,'$.content_hash'),NEW.id,NEW.created_at
  FROM gpt_p33_source_proposals p,json_each(p.record,'$.sources') j WHERE p.id=NEW.proposal_id;
 UPDATE gpt_p31_state SET revision=NEW.revision WHERE project_id=NEW.project_id;
 UPDATE gpt_p33_source_approvals SET used_at=NEW.created_at WHERE proposal_id=NEW.proposal_id;
 INSERT INTO gpt_p2_audit VALUES(NEW.request_id,NEW.actor_id,NEW.project_id,'source_import.commit','ok',NEW.created_at);
END;
