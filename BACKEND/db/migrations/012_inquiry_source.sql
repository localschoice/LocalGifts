-- ============================================================
-- Migration: 012_inquiry_source
-- Adds a source column to inquiry_submissions so partner
-- landing page submissions can be distinguished from general
-- business inquiries in the admin dashboard.
-- ============================================================

ALTER TABLE inquiry_submissions
  ADD COLUMN source TEXT NOT NULL DEFAULT 'general' CHECK (source IN ('general', 'partner'));
