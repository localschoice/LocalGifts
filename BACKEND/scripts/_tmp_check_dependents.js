import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../.env') });
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const PARTNER_ID = '52925be0-924a-43d4-8e6b-b8205b7dc8f8';

const { data: invites } = await sb.from('partner_invites').select('*').eq('partner_id', PARTNER_ID);
console.log('partner_invites:', invites);

const { data: locations } = await sb.from('locations').select('id,name,active').eq('partner_id', PARTNER_ID);
console.log('locations:', locations);

const { data: members } = await sb.from('partner_members').select('*').eq('partner_id', PARTNER_ID);
console.log('partner_members:', members);

const { data: rewards } = await sb.from('rewards').select('id').eq('partner_id', PARTNER_ID);
console.log('rewards:', rewards?.length ?? 0, 'rows');

const { data: referrals } = await sb.from('referrals').select('id').or(`referrer_pass_id.eq.${PARTNER_ID}`);
console.log('referrals (best-effort check):', referrals?.length ?? 0);
