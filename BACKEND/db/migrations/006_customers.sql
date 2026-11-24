-- Create customers table
CREATE TABLE IF NOT EXISTS public.customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    locale TEXT DEFAULT 'en',
    referral_code TEXT UNIQUE NOT NULL,
    total_referrals INTEGER DEFAULT 0,
    total_credit_earned INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

-- Note: The Node.js backend uses the Supabase Service Role Key to bypass RLS 
-- for inserting and querying customers during authentication.
-- If public/authenticated access is needed later, add corresponding policies here.

-- Ensure new columns exist in case the table was created prior to their addition
ALTER TABLE public.customers 
ADD COLUMN IF NOT EXISTS total_referrals INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS total_credit_earned INTEGER DEFAULT 0;
