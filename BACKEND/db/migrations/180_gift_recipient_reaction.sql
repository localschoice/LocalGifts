-- Review #1 - Gift Journey: optional recipient reaction, shared with the sender.
-- One reaction per Gift instance (an emoji, optionally with a short thank-you note).
-- Safe to re-run.
ALTER TABLE gift_instances
  ADD COLUMN IF NOT EXISTS reaction_emoji   text,
  ADD COLUMN IF NOT EXISTS reaction_message text,
  ADD COLUMN IF NOT EXISTS reacted_at       timestamptz;

ALTER TABLE gift_instances DROP CONSTRAINT IF EXISTS gift_instances_reaction_message_len;
ALTER TABLE gift_instances
  ADD CONSTRAINT gift_instances_reaction_message_len CHECK (reaction_message IS NULL OR char_length(reaction_message) <= 280);
