-- Onboarding resumability + customer preferences (Settings → Preferences,
-- and onboarding steps 1, 2, 3, 5 — step 4 "Following" is covered by the
-- existing likes feature).

-- 1. Resumability: last onboarding step (1-5) the user completed.
--    NULL = never started. Frontend resumes at onboarding_step + 1.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS onboarding_step SMALLINT;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_onboarding_step_range;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_onboarding_step_range
  CHECK (onboarding_step IS NULL OR onboarding_step BETWEEN 1 AND 5);

-- 2. One preferences row per customer.
--    cuisine_names is stored as opaque text — includes two synthetic
--    frontend-only values ("Other", "No preference") that don't correspond
--    to real category_labels rows, so it's intentionally not validated
--    against that table.
CREATE TABLE IF NOT EXISTS public.customer_preferences (
  customer_id        uuid        PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  area_slugs         text[]      NOT NULL DEFAULT '{}',
  city_names         text[]      NOT NULL DEFAULT '{}',
  category_slugs     text[]      NOT NULL DEFAULT '{}',
  cuisine_names      text[]      NOT NULL DEFAULT '{}',
  notification_keys  text[]      NOT NULL DEFAULT '{}',
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.customer_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to customer_preferences"
  ON public.customer_preferences FOR ALL
  USING (auth.role() = 'service_role');
