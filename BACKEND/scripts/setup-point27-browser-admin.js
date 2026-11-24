import 'dotenv/config';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';

const email = `point27-browser-admin-${Date.now()}@example.com`;
const password = 'TestAdminPass123!';
await supabaseAdmin.from('admin_users').insert({ email, password_hash: await bcrypt.hash(password, 10) });
console.log(JSON.stringify({ email, password }));
