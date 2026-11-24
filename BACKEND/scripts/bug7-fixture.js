// Review #7 browser-verification helper: create/mint/cleanup a throwaway user.
// node scripts/bug7-fixture.js create            -> {id,email}
// node scripts/bug7-fixture.js mint <email>      -> hashed_token
// node scripts/bug7-fixture.js cleanup <id>
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';
const [cmd, arg] = process.argv.slice(2);
if (cmd === 'create') {
  const email = `smoke.bug7.${Date.now()}@example.com`;
  const { data, error } = await supabaseAdmin.auth.admin.createUser({ email, password: 'OldPassword!123', email_confirm: true });
  if (error) throw error;
  console.log(JSON.stringify({ id: data.user.id, email }));
} else if (cmd === 'mint') {
  const { data, error } = await supabaseAdmin.auth.admin.generateLink({ type: 'recovery', email: arg });
  if (error) throw error;
  console.log(data.properties.hashed_token);
} else if (cmd === 'cleanup') {
  await supabaseAdmin.from('profiles').delete().eq('id', arg);
  const { error } = await supabaseAdmin.auth.admin.deleteUser(arg);
  console.log(error ? 'warn ' + error.message : 'deleted');
}
process.exit(0);
