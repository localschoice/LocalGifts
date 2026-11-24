-- ============================================================
-- Migration: 087_cart_contact
-- Contact Details step (LC Order) — name/phone/email attached to a
-- cart, same "all null until set" convention as fulfilment
-- (084_fulfilment_schema.sql). Set via PATCH .../cart/contact,
-- independent of fulfilment/benefit — no ordering dependency.
-- ============================================================

ALTER TABLE carts
  ADD COLUMN IF NOT EXISTS contact_name  text,
  ADD COLUMN IF NOT EXISTS contact_phone text,
  ADD COLUMN IF NOT EXISTS contact_email text;
