import { createClient } from '@supabase/supabase-js';
import chalk from 'chalk';

const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = process.env;

if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
  console.error(chalk.red('[Supabase] Missing SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY in .env'));
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

console.log(chalk.green('[Supabase] Client initialized'));

export default supabase;
