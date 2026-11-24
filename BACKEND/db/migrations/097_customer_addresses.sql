-- Address use, checkout reuse & saved addresses
-- Source: 05_LC_Address_Requirements_NL_EN.pdf (v1.0, 5 Aug 2026)
--
-- Two distinct concepts, deliberately kept in separate tables:
--   - active_addresses  — the address currently "in use" (Home, Discover,
--     checkout autofill). Set the moment a detected/manual/saved address is
--     confirmed; must persist cross-device/cross-login, so it lives on the
--     backend rather than in browser storage. One row per customer.
--   - saved_addresses   — named addresses (Home/Work/Sport/Other/Custom) the
--     customer explicitly chose to keep permanently under My LC → Address
--     settings. An address can be active without ever being saved.

-- 1. Active address — one row per customer, replaced wholesale on each
--    PUT, deleted wholesale on logout (privacy rule: clear session-only
--    active-address data on sign-out). Saved addresses are untouched by that.
CREATE TABLE IF NOT EXISTS public.active_addresses (
  customer_id        uuid        PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  source             text        NOT NULL CHECK (source IN ('current_location', 'manual', 'saved')),
  latitude           double precision NOT NULL,
  longitude          double precision NOT NULL,
  formatted_address  text        NOT NULL,
  street             text,
  house_number       text,
  addition           text,
  postal_code        text,
  city               text,
  country_code       text        CHECK (country_code IS NULL OR char_length(country_code) = 2),
  confirmed          boolean     NOT NULL DEFAULT true,
  confirmed_at       timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.active_addresses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to active_addresses"
  ON public.active_addresses FOR ALL
  USING (auth.role() = 'service_role');

-- 2. Saved addresses — the only way an address becomes permanent (never
--    implicit from active-address use). labelType "custom" requires
--    custom_label — enforced at the app layer (mirrors the
--    dietary_preferences validation pattern elsewhere in this codebase)
--    since a CHECK can't see sibling-column-dependent business rules this
--    cleanly, but a best-effort CHECK is added below as a backstop too.
CREATE TABLE IF NOT EXISTS public.saved_addresses (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id        uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  label_type         text        NOT NULL CHECK (label_type IN ('home', 'work', 'sport', 'other', 'custom')),
  custom_label       text        CHECK (label_type <> 'custom' OR (custom_label IS NOT NULL AND btrim(custom_label) <> '')),
  source             text        NOT NULL CHECK (source IN ('current_location', 'manual', 'saved')),
  latitude           double precision NOT NULL,
  longitude          double precision NOT NULL,
  formatted_address  text        NOT NULL,
  street             text,
  house_number       text,
  addition           text,
  postal_code        text,
  city               text,
  country_code       text        CHECK (country_code IS NULL OR char_length(country_code) = 2),
  confirmed          boolean     NOT NULL DEFAULT true,
  confirmed_at       timestamptz,
  is_default         boolean     NOT NULL DEFAULT false,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS saved_addresses_customer_id_idx ON public.saved_addresses(customer_id);

-- Single default at a time, enforced at the DB level as a backstop to the
-- app-layer "unset every other row" logic in the PATCH/POST handlers.
CREATE UNIQUE INDEX IF NOT EXISTS saved_addresses_one_default_per_customer
  ON public.saved_addresses(customer_id) WHERE is_default;

ALTER TABLE public.saved_addresses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to saved_addresses"
  ON public.saved_addresses FOR ALL
  USING (auth.role() = 'service_role');
