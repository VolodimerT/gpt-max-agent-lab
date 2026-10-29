-- Candidate only: no production migration executed. Ordinary SQL-writer protection, not DDL-admin protection.
-- Check every primary/unique conflict before SQLite REPLACE can implicitly delete a row.

CREATE TRIGGER p06_gpt_p31_source_revisions_no_replace BEFORE INSERT ON "gpt_p31_source_revisions"
WHEN EXISTS(SELECT 1 FROM "gpt_p31_source_revisions" WHERE ("project_id"=NEW."project_id" AND "source_id"=NEW."source_id" AND "revision"=NEW."revision"))
BEGIN SELECT RAISE(ABORT,'immutable_replace'); END;

--> statement-breakpoint
CREATE TRIGGER p06_gpt_p31_memory_revisions_no_replace BEFORE INSERT ON "gpt_p31_memory_revisions"
WHEN EXISTS(SELECT 1 FROM "gpt_p31_memory_revisions" WHERE ("project_id"=NEW."project_id" AND "memory_id"=NEW."memory_id" AND "revision"=NEW."revision") OR ("project_id"=NEW."project_id" AND "memory_id"=NEW."memory_id" AND "project_revision"=NEW."project_revision"))
BEGIN SELECT RAISE(ABORT,'immutable_replace'); END;

--> statement-breakpoint
CREATE TRIGGER p06_gpt_p31_proposals_no_replace BEFORE INSERT ON "gpt_p31_proposals"
WHEN EXISTS(SELECT 1 FROM "gpt_p31_proposals" WHERE ("id"=NEW."id") OR ("actor_id"=NEW."actor_id" AND "project_id"=NEW."project_id" AND "idempotency_key"=NEW."idempotency_key"))
BEGIN SELECT RAISE(ABORT,'immutable_replace'); END;

--> statement-breakpoint
CREATE TRIGGER p06_gpt_p31_changes_no_replace BEFORE INSERT ON "gpt_p31_changes"
WHEN EXISTS(SELECT 1 FROM "gpt_p31_changes" WHERE ("id"=NEW."id") OR ("proposal_id"=NEW."proposal_id") OR ("request_id"=NEW."request_id") OR ("actor_id"=NEW."actor_id" AND "project_id"=NEW."project_id" AND "idempotency_key"=NEW."idempotency_key"))
BEGIN SELECT RAISE(ABORT,'immutable_replace'); END;

--> statement-breakpoint
CREATE TRIGGER p06_gpt_p33_source_proposals_no_replace BEFORE INSERT ON "gpt_p33_source_proposals"
WHEN EXISTS(SELECT 1 FROM "gpt_p33_source_proposals" WHERE ("id"=NEW."id") OR ("actor_id"=NEW."actor_id" AND "project_id"=NEW."project_id" AND "idempotency_key"=NEW."idempotency_key"))
BEGIN SELECT RAISE(ABORT,'immutable_replace'); END;

--> statement-breakpoint
CREATE TRIGGER p06_gpt_p33_source_changes_no_replace BEFORE INSERT ON "gpt_p33_source_changes"
WHEN EXISTS(SELECT 1 FROM "gpt_p33_source_changes" WHERE ("id"=NEW."id") OR ("proposal_id"=NEW."proposal_id") OR ("request_id"=NEW."request_id") OR ("actor_id"=NEW."actor_id" AND "project_id"=NEW."project_id" AND "idempotency_key"=NEW."idempotency_key"))
BEGIN SELECT RAISE(ABORT,'immutable_replace'); END;

--> statement-breakpoint
CREATE TRIGGER p06_gpt_p33_source_events_no_replace BEFORE INSERT ON "gpt_p33_source_events"
WHEN EXISTS(SELECT 1 FROM "gpt_p33_source_events" WHERE ("project_id"=NEW."project_id" AND "source_id"=NEW."source_id" AND "source_revision"=NEW."source_revision"))
BEGIN SELECT RAISE(ABORT,'immutable_replace'); END;

--> statement-breakpoint
CREATE TRIGGER p06_gpt_p2_check_receipts_no_replace BEFORE INSERT ON "gpt_p2_check_receipts"
WHEN EXISTS(SELECT 1 FROM "gpt_p2_check_receipts" WHERE ("request_id"=NEW."request_id"))
BEGIN SELECT RAISE(ABORT,'immutable_replace'); END;

--> statement-breakpoint
CREATE TRIGGER p06_gpt_p31_approvals_no_replace BEFORE INSERT ON "gpt_p31_approvals"
WHEN EXISTS(SELECT 1 FROM "gpt_p31_approvals" WHERE ("id"=NEW."id") OR ("proposal_id"=NEW."proposal_id") OR ("request_id"=NEW."request_id"))
BEGIN SELECT RAISE(ABORT,'immutable_replace'); END;

--> statement-breakpoint
CREATE TRIGGER p06_gpt_p33_source_approvals_no_replace BEFORE INSERT ON "gpt_p33_source_approvals"
WHEN EXISTS(SELECT 1 FROM "gpt_p33_source_approvals" WHERE ("id"=NEW."id") OR ("proposal_id"=NEW."proposal_id") OR ("request_id"=NEW."request_id"))
BEGIN SELECT RAISE(ABORT,'immutable_replace'); END;

--> statement-breakpoint
-- P0.7: UPDATE OR REPLACE also deletes UNIQUE-conflicting rows, without INSERT guards.
-- Approval binding is immutable; the existing unused -> consumed transition remains legal.
CREATE TRIGGER p07_memory_approval_transition BEFORE UPDATE ON gpt_p31_approvals
WHEN NEW.id IS NOT OLD.id OR NEW.proposal_id IS NOT OLD.proposal_id
 OR NEW.actor_id IS NOT OLD.actor_id OR NEW.project_id IS NOT OLD.project_id
 OR NEW.content_hash IS NOT OLD.content_hash OR NEW.base_revision IS NOT OLD.base_revision
 OR NEW.epoch IS NOT OLD.epoch OR NEW.session_hash IS NOT OLD.session_hash
 OR NEW.created_at IS NOT OLD.created_at OR NEW.expires_at IS NOT OLD.expires_at
 OR NEW.request_id IS NOT OLD.request_id
 OR (OLD.used_at IS NOT NULL AND NEW.used_at IS NOT OLD.used_at)
BEGIN SELECT RAISE(ABORT,'immutable_approval_transition'); END;

--> statement-breakpoint
CREATE TRIGGER p07_source_approval_transition BEFORE UPDATE ON gpt_p33_source_approvals
WHEN NEW.id IS NOT OLD.id OR NEW.proposal_id IS NOT OLD.proposal_id
 OR NEW.actor_id IS NOT OLD.actor_id OR NEW.project_id IS NOT OLD.project_id
 OR NEW.content_hash IS NOT OLD.content_hash OR NEW.base_revision IS NOT OLD.base_revision
 OR NEW.epoch IS NOT OLD.epoch OR NEW.session_hash IS NOT OLD.session_hash
 OR NEW.created_at IS NOT OLD.created_at OR NEW.expires_at IS NOT OLD.expires_at
 OR NEW.request_id IS NOT OLD.request_id
 OR (OLD.used_at IS NOT NULL AND NEW.used_at IS NOT OLD.used_at)
BEGIN SELECT RAISE(ABORT,'immutable_approval_transition'); END;
