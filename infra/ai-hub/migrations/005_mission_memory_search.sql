-- Search the retained LAB mission history without copying goals or reports.
CREATE INDEX hub_jobs_goal_search ON hub.jobs USING gin (to_tsvector('simple', goal));
