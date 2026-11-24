-- 224: Developer Addendum 16 Nov 2026 (point 4): Dutch Gift Page property "Deels te besteden" becomes "In delen te besteden".
-- English is unchanged. Idempotent.
UPDATE lg_cms_content SET value = 'In delen te besteden', updated_at = now()
WHERE locale = 'nl' AND value = 'Deels te besteden';
