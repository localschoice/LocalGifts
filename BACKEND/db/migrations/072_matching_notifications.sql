-- Matching & notifications feature:
--   1. deals.published_at — auto-set on insert, never exposed in the admin
--      form. Used by the matching service as the "publication date" signal
--      the client asked for, distinct from start_date/end_date (deal
--      validity window) and active (on/off switch).
--   2. Extend activities to double as the notification-delivery record
--      (in-app + email), per the client's notification-structure spec.

ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS published_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS notification_type text,
  ADD COLUMN IF NOT EXISTS location_id       uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS deal_id           uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS channel           text NOT NULL DEFAULT 'in_app' CHECK (channel IN ('in_app', 'email')),
  ADD COLUMN IF NOT EXISTS language          text,
  ADD COLUMN IF NOT EXISTS scheduled_at      timestamptz,
  ADD COLUMN IF NOT EXISTS sent_at           timestamptz,
  ADD COLUMN IF NOT EXISTS clicked_at        timestamptz,
  ADD COLUMN IF NOT EXISTS status            text NOT NULL DEFAULT 'sent' CHECK (status IN ('pending', 'sent', 'failed')),
  ADD COLUMN IF NOT EXISTS dedup_key         text;

-- read_at mirrors the existing is_read flag (070) with a timestamp; is_read
-- stays as-is since the unread-count index/queries already depend on it.
ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS read_at timestamptz;

-- Existing rows predate the channel column's notion of "in-app only" — they
-- already are in-app entries, default 'in_app' above covers them.

-- One notification per (member, notification_type, entity, channel) — this
-- is what stops the same Benefit/Location being notified twice.
CREATE UNIQUE INDEX IF NOT EXISTS idx_activities_dedup_key
  ON public.activities (dedup_key)
  WHERE dedup_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_activities_channel_status
  ON public.activities (channel, status)
  WHERE channel = 'email';
