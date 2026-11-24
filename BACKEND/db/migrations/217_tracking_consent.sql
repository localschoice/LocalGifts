-- ============================================================
-- 217: tracking consent + campaign source on the checkout intent (tracking option B, docs/client-reports/Tracking_Options.md)
--
-- lg_checkout_intents.tracking = what the buyer's browser sent with the intent (services/metaCapi.service.js:sanitizeTrackingInput):
--   { v, marketing_consent, analytics_consent, captured_at,
--     source: { utm_source, utm_medium, utm_campaign, utm_term, utm_content, qr, referrer_host, landing_path },
--     -- only with marketing consent:
--     fbp, fbc, client_ip_address, client_user_agent, event_source_url }
-- NULL for every existing intent and whenever tracking is switched off (no NEXT_PUBLIC_POSTHOG_KEY / NEXT_PUBLIC_META_PIXEL_ID).
-- The webhook sends a Meta Conversions API Purchase only when tracking->>'marketing_consent' = 'true'.
--
-- Additive only. The backend works without it (the column is written only when a client sends `tracking`, a missing column is
-- retried without it, and the webhook treats a failed read as "no consent"). Apply BEFORE switching the tracking env vars on.
-- Safe to re-run.
-- ============================================================
ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS tracking jsonb;
COMMENT ON COLUMN lg_checkout_intents.tracking IS 'Tracking consent + first-touch campaign source sent by the buyer''s browser (migration 217). Device identifiers only with marketing consent.';
NOTIFY pgrst, 'reload schema';
