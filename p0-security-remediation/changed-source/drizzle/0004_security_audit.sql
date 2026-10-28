-- Candidate migration only; not applied to production. DDL-capable admins can remove triggers.
CREATE TRIGGER gpt_audit_no_update BEFORE UPDATE ON gpt_p2_audit BEGIN SELECT RAISE(ABORT,'immutable_audit'); END;
--> statement-breakpoint
CREATE TRIGGER gpt_audit_no_delete BEFORE DELETE ON gpt_p2_audit BEGIN SELECT RAISE(ABORT,'immutable_audit'); END;
