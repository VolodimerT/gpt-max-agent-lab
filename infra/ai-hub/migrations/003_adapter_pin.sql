ALTER TABLE hub.jobs ADD COLUMN adapter_pin text NOT NULL DEFAULT 'UNVERIFIED';
CREATE OR REPLACE FUNCTION hub.job_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.id,NEW.project,NEW.actor,NEW.idem,NEW.request_hash,NEW.goal,NEW.source_pin,NEW.adapter_pin)
    IS DISTINCT FROM (OLD.id,OLD.project,OLD.actor,OLD.idem,OLD.request_hash,OLD.goal,OLD.source_pin,OLD.adapter_pin)
 THEN RAISE EXCEPTION 'immutable_job_identity'; END IF;
 IF OLD.claimed AND NOT NEW.claimed THEN RAISE EXCEPTION 'execution_identity_spent'; END IF;
 IF OLD.binding IS NOT NULL AND (NEW.binding,NEW.plan) IS DISTINCT FROM (OLD.binding,OLD.plan)
 THEN RAISE EXCEPTION 'immutable_job_plan'; END IF;
 RETURN NEW;
END $$;
