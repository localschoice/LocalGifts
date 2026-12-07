-- 266: Gift security, Receipt code for shared Gifts (client approval 7 Dec 2026).
--
-- A Gift sent with "share it yourself" (gift_instances.delivery_mode = 'share') gets a six-digit Receipt code after payment. The link
-- alone no longer opens it: the recipient enters the code once per browser/device, which then keeps access for 30 days (never beyond the
-- Gift's validity). The code is separate from the redemption code (gift_code / QR) and never redeems anything.
--
--   gift_receipt_codes      one row per protected Gift. No row = no code (Gifts shared before this release keep opening with the link,
--                           until the sender turns the code on with "New code").
--     code_hash             keyed hash (HMAC-SHA256 with a server secret that is not in the database) of the current code
--     code_cipher           the current code encrypted (AES-256-GCM, server key) so the signed-in sender can see it again in Given
--     version               raised by every "New code"; a device session only counts for the version it was opened with
--     verified_at           first correct entry of the current code (the sender then no longer sees the code)
--     failed_attempts       wrong entries of the current code; at the limit the code is locked (locked_at) and the sender makes a new one
--   gift_receipt_sessions   one row per browser/device that entered the correct code. Only a hash of the device token is stored. Revoked
--                           by "New code", by saving the Gift to an account, and expired after 30 days / at the Gift's expiry.
--
-- Service role only (RLS on, no policies). Safe to re-run. The backend tolerates this migration not being applied yet (no codes are
-- issued and every Gift opens as before).
BEGIN;

CREATE TABLE IF NOT EXISTS gift_receipt_codes (
  gift_instance_id uuid        PRIMARY KEY REFERENCES gift_instances(id) ON DELETE CASCADE,
  code_hash        text        NOT NULL,
  code_cipher      text,
  version          integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
  issued_at        timestamptz NOT NULL DEFAULT now(),
  issued_by        text        NOT NULL DEFAULT 'payment' CHECK (issued_by IN ('payment', 'sender')),
  verified_at      timestamptz,
  failed_attempts  integer     NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_at        timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gift_receipt_sessions (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_instance_id uuid        NOT NULL REFERENCES gift_instances(id) ON DELETE CASCADE,
  code_version     integer     NOT NULL,
  token_hash       text        NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  expires_at       timestamptz NOT NULL,
  last_used_at     timestamptz,
  revoked_at       timestamptz,
  CONSTRAINT gift_receipt_sessions_expiry_check CHECK (expires_at > created_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_gift_receipt_sessions_token ON gift_receipt_sessions (token_hash);
CREATE INDEX IF NOT EXISTS idx_gift_receipt_sessions_gift ON gift_receipt_sessions (gift_instance_id) WHERE revoked_at IS NULL;

ALTER TABLE gift_receipt_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE gift_receipt_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gift_receipt_codes, gift_receipt_sessions FROM anon, authenticated;
GRANT ALL ON gift_receipt_codes, gift_receipt_sessions TO service_role;

COMMENT ON TABLE gift_receipt_codes IS 'Gift security (7 Dec 2026): the Receipt code of a shared Gift (hashed + encrypted copy for the sender). No row = opens with the link.';
COMMENT ON COLUMN gift_receipt_codes.code_hash IS 'HMAC-SHA256 of the current code with a server secret outside the database. Never the code itself.';
COMMENT ON COLUMN gift_receipt_codes.code_cipher IS 'AES-256-GCM copy of the current code for the signed-in sender (Given). Server key outside the database.';
COMMENT ON COLUMN gift_receipt_codes.version IS 'Raised by every New code; older codes and their device sessions stop working.';
COMMENT ON COLUMN gift_receipt_codes.failed_attempts IS 'Wrong entries of the current code; at the limit the code is locked and only a New code opens the Gift.';
COMMENT ON TABLE gift_receipt_sessions IS 'Gift security: a browser/device that entered the correct Receipt code (token hash only). 30 days, capped at the Gift expiry.';

COMMIT;

NOTIFY pgrst, 'reload schema';
