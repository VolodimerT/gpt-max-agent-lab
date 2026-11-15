-- Last canonical checkpoint observed by the LAB worker. Final evidence is separate.
ALTER TABLE hub.jobs ADD COLUMN progress jsonb;
