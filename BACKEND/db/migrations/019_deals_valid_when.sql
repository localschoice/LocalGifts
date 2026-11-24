-- Add valid_when column to deals table
-- This is Z in the XYZ deal formula: the time/condition when the deal is valid
-- e.g. "Today only", "Every Tuesday to Thursday", "Anytime"
ALTER TABLE deals ADD COLUMN IF NOT EXISTS valid_when text;
