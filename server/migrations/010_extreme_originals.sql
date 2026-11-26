-- "Extreme" difficulty tier and the DataDrill Original flag (docs §8.12, §13.2).
-- Originals are problems written for this platform rather than modelled on a
-- reported interview question; they get a distinct card in problem lists.
ALTER TABLE problems DROP CONSTRAINT problems_difficulty_check;
ALTER TABLE problems ADD CONSTRAINT problems_difficulty_check
  CHECK (difficulty IN ('Easy', 'Medium', 'Hard', 'Extreme'));
ALTER TABLE problems ADD COLUMN original boolean NOT NULL DEFAULT false;
CREATE INDEX problems_original_idx ON problems (track_id) WHERE original;
