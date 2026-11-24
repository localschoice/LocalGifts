-- Migration: 054_likes.sql
-- "Likes" (save/favorite) feature — a customer can like a location or a deal.
--
-- FK constraints are omitted intentionally, same as claims (043_claims.sql) —
-- referential integrity is enforced at the application layer.

CREATE TABLE IF NOT EXISTS likes (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id   uuid        NOT NULL,
  entity_type   text        NOT NULL CHECK (entity_type IN ('location', 'deal')),
  entity_id     uuid        NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (customer_id, entity_type, entity_id)
);

ALTER TABLE likes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to likes"
  ON likes FOR ALL
  USING (auth.role() = 'service_role');

CREATE INDEX IF NOT EXISTS idx_likes_customer_id ON likes (customer_id);
CREATE INDEX IF NOT EXISTS idx_likes_entity      ON likes (entity_type, entity_id);
