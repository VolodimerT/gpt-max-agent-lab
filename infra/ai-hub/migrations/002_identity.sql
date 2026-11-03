CREATE FUNCTION hub.job_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.id,NEW.project,NEW.actor,NEW.idem,NEW.request_hash,NEW.goal,NEW.source_pin)
    IS DISTINCT FROM (OLD.id,OLD.project,OLD.actor,OLD.idem,OLD.request_hash,OLD.goal,OLD.source_pin)
 THEN RAISE EXCEPTION 'immutable_job_identity'; END IF;
 IF OLD.claimed AND NOT NEW.claimed THEN RAISE EXCEPTION 'execution_identity_spent'; END IF;
 IF OLD.binding IS NOT NULL AND (NEW.binding,NEW.plan) IS DISTINCT FROM (OLD.binding,OLD.plan)
 THEN RAISE EXCEPTION 'immutable_job_plan'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER job_identity BEFORE UPDATE ON hub.jobs FOR EACH ROW EXECUTE FUNCTION hub.job_identity();
