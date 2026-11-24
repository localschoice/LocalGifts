-- Migration: 145_lg_notification_preferences_default_en.sql
-- Description: Update default notification locale for businesses to English

ALTER TABLE lg_notification_preferences ALTER COLUMN locale SET DEFAULT 'en';
