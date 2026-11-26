-- Data Modeling drills (docs §13.2): what the learner sees for a non-code
-- answer format — options, a schema to inspect, functional dependencies, a
-- transaction schedule. Visible by design; answer keys stay in hidden
-- problem_tests rows like every other track.
ALTER TABLE problems ADD COLUMN spec jsonb;
