-- 230: Task 1 (18 Nov 2026) Gift Maker drafts. A business may save an unfinished Gift ("Concept opslaan") before its title, price or
-- value is filled in. Only a DRAFT may miss them: a published or paused Gift keeps exactly the old guarantees. Idempotent.
ALTER TABLE gifts ALTER COLUMN title_nl DROP NOT NULL;
ALTER TABLE gifts ALTER COLUMN title_en DROP NOT NULL;
ALTER TABLE gifts ALTER COLUMN price_cents DROP NOT NULL;

ALTER TABLE gifts DROP CONSTRAINT IF EXISTS gifts_complete_unless_draft;
ALTER TABLE gifts ADD CONSTRAINT gifts_complete_unless_draft
  CHECK (status = 'draft' OR (title_nl IS NOT NULL AND title_en IS NOT NULL AND price_cents IS NOT NULL));

-- Was: CHECK (type <> 'value' OR value_cents IS NOT NULL). A Value draft may not have its amount yet.
ALTER TABLE gifts DROP CONSTRAINT IF EXISTS gifts_value_type_has_value;
ALTER TABLE gifts ADD CONSTRAINT gifts_value_type_has_value
  CHECK (type <> 'value' OR value_cents IS NOT NULL OR status = 'draft');

COMMENT ON CONSTRAINT gifts_complete_unless_draft ON gifts IS 'Task 1 drafts: only a draft Gift may be saved without titles or price.';
