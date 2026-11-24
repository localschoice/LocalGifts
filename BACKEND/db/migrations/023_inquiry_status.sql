-- ============================================================
-- Migration: 023_inquiry_status
-- Adds a status column to inquiry_submissions so admins can
-- track whether an inquiry has been approved or declined.
-- ============================================================

ALTER TABLE inquiry_submissions
  ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'declined'));
