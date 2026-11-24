-- Add onboarding_completed flag to profiles (the customer table since the
-- Supabase Auth migration in 034), defaulting to false for existing and new rows
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT false;
