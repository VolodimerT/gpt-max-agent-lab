-- Isolated H1 schema. No Core/production migration. Application role is NOT a DDL administrator.
CREATE SCHEMA hub;
CREATE TABLE hub.jobs (
 id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{32}$'),
 project text NOT NULL, actor text NOT NULL, idem text NOT NULL, request_hash text NOT NULL,
 goal text NOT NULL, source_pin text NOT NULL, plan jsonb, binding text,
 state text NOT NULL CHECK (state IN ('RESERVED','PLANNED','QUEUED','RUNNING','COMPLETED','CANCELLED','CANCELLING','BLOCKED','QUARANTINED','RECOVERY_REQUIRED')),
 revision bigint NOT NULL DEFAULT 1, nonce text, approval_until timestamptz,
 cancel_requested boolean NOT NULL DEFAULT false, claimed boolean NOT NULL DEFAULT false,
 lease_until timestamptz, worker_id text, result jsonb, error text,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(project,actor,idem)
);
CREATE INDEX hub_jobs_queue ON hub.jobs(state,created_at);
CREATE TABLE hub.requests (
 project text NOT NULL, actor text NOT NULL, idem text NOT NULL, request_hash text NOT NULL,
 job_id text NOT NULL REFERENCES hub.jobs(id), response jsonb NOT NULL,
 PRIMARY KEY(project,actor,idem)
);
CREATE TABLE hub.audit (
 seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, job_id text NOT NULL REFERENCES hub.jobs(id),
 event text NOT NULL, revision bigint NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION hub.immutable() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN RAISE EXCEPTION 'immutable_record'; END $$;
CREATE TRIGGER audit_immutable BEFORE UPDATE OR DELETE ON hub.audit FOR EACH ROW EXECUTE FUNCTION hub.immutable();
CREATE TRIGGER requests_immutable BEFORE UPDATE OR DELETE ON hub.requests FOR EACH ROW EXECUTE FUNCTION hub.immutable();
-- Append-only here is an app-role guarantee, not independent witness or DBA protection.
