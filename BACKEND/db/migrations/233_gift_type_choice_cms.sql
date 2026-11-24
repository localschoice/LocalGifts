-- 233: EN Gift type short names "Choice" and "Surprise" everywhere (client answer 1, 19 Nov 2026: "Use the previously approved short
-- names: Choice and Surprise. Keep them consistent throughout the English interface."). Replaces the EN name "Free Choice" (migration
-- 221) and any leftover "Your Choice" (migration 213) in the LG CMS. NL stays Zelf kiezen / Verrassing. Only EN rows that still carry an
-- old name change. Idempotent: a second run matches nothing.
BEGIN;
UPDATE lg_cms_content
SET value = replace(replace(replace(replace(value, 'FREE CHOICE', 'CHOICE'), 'YOUR CHOICE', 'CHOICE'), 'Free Choice', 'Choice'), 'Your Choice', 'Choice'),
    updated_at = now()
WHERE locale = 'en'
  AND (value LIKE '%Free Choice%' OR value LIKE '%Your Choice%' OR value LIKE '%FREE CHOICE%' OR value LIKE '%YOUR CHOICE%');
COMMIT;
