-- Migration: 120_business_capabilities.sql
-- Business Capabilities System (Phase 2, TASK 2) — per docs/LG_ARCHITECTURE_PLAN.md
-- §5 / client's locked architecture doc: "make access explicitly configurable
-- per business, rather than hardcoded purely by business type."
--
-- Scope decision — PARTNER level, not location level:
--   `partners` is the tenant boundary the rest of Business OS already uses as
--   its top-level identity (requirePartnerAuth resolves req.partner.partnerId;
--   Team & Access, payout details, and login are all partner-scoped, not
--   location-scoped — see middleware/requirePartnerAuth.js and
--   services/business.team.service.js). The client's own example — "Business
--   A has Gifts=ON" — names a business, not a venue, and a business in this
--   system logs in and gets billed at the partner level (partners.email is
--   the login identity). A partner can operate multiple locations (confirmed
--   live: 2 of 5 real partners in the connected project each own 2
--   locations) — capabilities apply to all of a partner's locations at once,
--   matching how a SaaS entitlement/subscription tier typically works
--   (subscribe once, use everywhere you operate), not how a single venue's
--   day-to-day operational settings work.
--
--   This is deliberately NOT the same layer as locations.pickup_available /
--   locations.delivery_available / locations.dine_in_available /
--   locations.accepting_orders (084_fulfilment_schema.sql and friends) —
--   those are existing PER-LOCATION operational toggles a merchant flips
--   under Business OS → Availability once their business already has access
--   to that feature category. business_capabilities sits one layer above:
--   whether the business is ALLOWED to use the feature category at all,
--   controlled by admin (an entitlement gate), not by the merchant. A
--   business without 'ordering' capability shouldn't reach the Availability
--   page's ordering controls in the first place — enforcing that is a
--   product decision the current task deliberately does not extend to (LC's
--   ordering/pickup/delivery are already live and ungated; retrofitting a
--   gate onto them is out of scope here — see BACKEND/API_DOCS_LG.md
--   "Business Capabilities" section for the full scope note). This task
--   wires the gate onto LG (Gifts) only, since that's the one capability
--   with real launch-time significance today.
--
-- "No row = disabled" by design (sparse table) — avoids needing a backfill
-- migration every time a new capability is added later; see
-- services/business.capabilities.service.js:CAPABILITY_DEFAULTS for the
-- default resolution.

CREATE TABLE IF NOT EXISTS business_capabilities (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id  uuid        NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  capability  text        NOT NULL CHECK (capability IN ('gifts', 'ordering', 'pickup', 'delivery', 'reservations', 'bookings')),
  enabled     boolean     NOT NULL DEFAULT false,
  enabled_at  timestamptz,
  enabled_by  uuid, -- admin_users.id of the admin who last changed this row; null for the system-set backfill below
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (partner_id, capability)
);

ALTER TABLE business_capabilities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to business_capabilities"
  ON business_capabilities FOR ALL
  USING (auth.role() = 'service_role');

CREATE INDEX IF NOT EXISTS idx_business_capabilities_partner ON business_capabilities (partner_id);

-- Keep updated_at current on every UPDATE (same trigger-free pattern as the
-- rest of this codebase — application code sets updated_at explicitly on
-- write, see services/business.capabilities.service.js).

-- ─── Backfill: existing LG usage → gifts=true ──────────────────────────────
-- Any partner who already owns a location with at least one gift template
-- clearly already has Gifts in active use — grant it explicitly so this
-- migration doesn't retroactively lock anyone out of a product they're
-- already using. enabled_by is left NULL (system-set default, not an admin
-- action) per the column's own comment above.
INSERT INTO business_capabilities (partner_id, capability, enabled, enabled_at)
SELECT DISTINCT l.partner_id, 'gifts', true, now()
FROM gifts g
JOIN locations l ON l.id = g.location_id
WHERE l.partner_id IS NOT NULL
ON CONFLICT (partner_id, capability) DO NOTHING;
