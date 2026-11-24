import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../.env') });
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const EMAIL = 'talhasifat11@gmail.com';

// 1. Check partners table directly (case-insensitive, the real check assertEmailNotLinkedToAnotherPartner uses)
const { data: partnerRows, error: partnerErr } = await sb.from('partners').select('*').ilike('email', EMAIL);
console.log('PARTNERS (ilike match):', partnerRows, partnerErr?.message);

// 2. Check partner_members table
const { data: memberRows, error: memberErr } = await sb.from('partner_members').select('*').ilike('email', EMAIL);
console.log('PARTNER_MEMBERS (ilike match):', memberRows, memberErr?.message);

// 3. Try the actual Supabase Auth createUser call directly to see the REAL error
const { data: createData, error: createErr } = await sb.auth.admin.createUser({
  email: EMAIL,
  password: 'TestPassword123!',
  email_confirm: false,
});
console.log('createUser attempt:', createData?.user ? { id: createData.user.id, email: createData.user.email } : null, createErr ? { message: createErr.message, code: createErr.code, status: createErr.status } : null);

// If it succeeded, clean it up immediately (this was just a diagnostic probe)
if (createData?.user) {
  await sb.auth.admin.deleteUser(createData.user.id);
  console.log('(cleaned up the diagnostic probe user)');
}
