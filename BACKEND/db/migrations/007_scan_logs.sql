-- Migration: 007_scan_logs.sql
-- Creates the scan_logs table to record every QR scan attempt.
-- Every scan is logged regardless of result (Active, Expired, Invalid).

CREATE TABLE IF NOT EXISTS scan_logs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pass_id     uuid NOT NULL REFERENCES passes(id) ON DELETE CASCADE,
  scanned_at  timestamptz NOT NULL DEFAULT now(),
  result      text NOT NULL CHECK (result IN ('Active', 'Expired', 'Invalid'))
);

-- Index for fast lookups by pass
CREATE INDEX IF NOT EXISTS idx_scan_logs_pass_id ON scan_logs (pass_id);

-- RLS: service role only — venue scanners go through our API, never direct DB access
ALTER TABLE scan_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to scan_logs"
  ON scan_logs
  FOR ALL
  USING (auth.role() = 'service_role');
