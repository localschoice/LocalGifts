-- 239: Business logo on the Store Page (#3, client 24 Nov 2026). Idempotent.
-- The business uploads a logo; it is only shown publicly after Admin approval. Admin can approve, reject (with a reason) or set /
-- replace / remove the logo directly (override). `logo_url` = the approved, public logo; `logo_pending_url` = the upload waiting for
-- review. A new upload never replaces the live logo until it is approved.
ALTER TABLE locations ADD COLUMN IF NOT EXISTS logo_url text;
ALTER TABLE locations ADD COLUMN IF NOT EXISTS logo_pending_url text;
ALTER TABLE locations ADD COLUMN IF NOT EXISTS logo_status text NOT NULL DEFAULT 'none';
ALTER TABLE locations ADD COLUMN IF NOT EXISTS logo_review_note text;
ALTER TABLE locations ADD COLUMN IF NOT EXISTS logo_reviewed_at timestamptz;
ALTER TABLE locations ADD COLUMN IF NOT EXISTS logo_submitted_at timestamptz;

DO $$ BEGIN
  ALTER TABLE locations ADD CONSTRAINT locations_logo_status_check CHECK (logo_status IN ('none', 'pending', 'approved', 'rejected'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS locations_logo_pending_idx ON locations (logo_submitted_at) WHERE logo_status = 'pending';

COMMENT ON COLUMN locations.logo_url IS '#3: the approved public Store Page logo (Admin-approved or Admin-set).';
COMMENT ON COLUMN locations.logo_pending_url IS '#3: a business-uploaded logo waiting for Admin review; never public.';
