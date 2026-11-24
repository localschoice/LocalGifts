-- Direct user bug fix, 2026-09-10: the "You're live!" celebration screen
-- (OnboardingLiveScreen.jsx, Track 03 TASK 2 board screens 13-14) was
-- gated purely by a per-browser localStorage flag (AuthGuard.jsx's
-- hasCelebratedGoLive/markCelebratedGoLive). That's fragile in exactly the
-- way the user hit: a different browser/device, an incognito window, or
-- cleared site data all forget the flag independently, so the same
-- business kept seeing the celebration "every time" instead of once. This
-- adds a durable, server-side flag on `partners` itself — one real source
-- of truth, not per-viewer client storage — and business.controller.js's
-- getSession/celebrateGoLive read and set it directly.
ALTER TABLE partners
  ADD COLUMN IF NOT EXISTS onboarding_live_celebrated_at timestamptz;
