// Checks what the public (publishable) key can reach, after migration 200.
// Read-only: counts rows with HEAD requests and never prints row data.
// Run from BACKEND/: node --env-file=.env scripts/verify-public-access-lockdown.mjs
const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service } = process.env;

const headers = (key) => ({ apikey: key, Authorization: `Bearer ${key}` });

const spec = await (await fetch(`${url}/rest/v1/`, { headers: headers(service) })).json();
const tables = Object.keys(spec.definitions ?? {}).sort();
const functions = Object.keys(spec.paths ?? {}).filter((p) => p.startsWith('/rpc/'));

const open = [];
for (const table of tables) {
  const res = await fetch(`${url}/rest/v1/${table}?select=*&limit=1`, {
    method: 'HEAD',
    headers: { ...headers(anon), Prefer: 'count=exact' },
  });
  const rows = Number((res.headers.get('content-range') ?? '/0').split('/')[1]);
  if (res.ok && rows > 0) open.push(`${table} (${rows})`);
}

const anonSpec = await fetch(`${url}/rest/v1/`, { headers: headers(anon) });
const anonFunctions = anonSpec.ok
  ? Object.keys((await anonSpec.json()).paths ?? {}).filter((p) => p.startsWith('/rpc/'))
  : [];

console.log(`Tables checked: ${tables.length}`);
console.log(`Readable with the public key: ${open.length}`);
open.forEach((t) => console.log(`  OPEN  ${t}`));
console.log(`Functions in the API: ${functions.length}, visible to the public key: ${anonFunctions.length}`);
anonFunctions.forEach((f) => console.log(`  OPEN  ${f}`));

const passed = open.length === 0 && anonFunctions.length === 0;
console.log(passed ? 'PASS: public key has no data access' : 'FAIL: public key still has access');
process.exit(passed ? 0 : 1);
