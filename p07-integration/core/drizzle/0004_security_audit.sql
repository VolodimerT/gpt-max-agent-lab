-- Candidate migration only; not applied to production. DDL-capable admins can remove triggers.
CREATE TRIGGER gpt_audit_no_update BEFORE UPDATE ON gpt_p2_audit BEGIN SELECT RAISE(ABORT,'immutable_audit'); END;
--> statement-breakpoint
CREATE TRIGGER gpt_audit_no_delete BEFORE DELETE ON gpt_p2_audit BEGIN SELECT RAISE(ABORT,'immutable_audit'); END;
--> statement-breakpoint
-- REPLACE can delete a conflicting row without DELETE triggers when recursive_triggers is off.
CREATE TRIGGER gpt_audit_no_replace BEFORE INSERT ON gpt_p2_audit WHEN EXISTS(SELECT 1 FROM gpt_p2_audit WHERE request_id=NEW.request_id) BEGIN SELECT RAISE(ABORT,'immutable_audit'); END;
