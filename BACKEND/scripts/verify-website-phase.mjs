/**
 * W04 launch addendum: proves the website-phase API and the public-form throttle WITHOUT touching any real database.
 *
 * Supabase is replaced by a small local stub (SUPABASE_URL is forced to 127.0.0.1 before anything is imported), so this never reads
 * .env and never reaches the live project. Only the real controllers, services and middleware are mounted; app.js and bin/www
 * (which start the cron jobs) are not loaded.
 *
 * Run: node scripts/verify-website-phase.mjs
 */
import http from 'node:http';
import express from 'express';
import jwt from 'jsonwebtoken';

const state = { setting: null, audit: [], contact: [], writes: [] };
const ADMIN_ID = '11111111-1111-4111-8111-111111111111';

const stub = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const url = new URL(req.url, 'http://stub');
    const table = url.pathname.replace('/rest/v1/', '');
    const body = raw ? JSON.parse(raw) : null;
    const send = (code, json) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(json)); };
    if (req.method !== 'GET') state.writes.push(table);

    if (table === 'admin_users') return send(200, { id: ADMIN_ID, disabled_at: null, disabled: false, active: true });
    if (table === 'site_settings') {
      if (req.method === 'GET') return state.setting ? send(200, state.setting) : send(200, null);
      const row = Array.isArray(body) ? body[0] : body;
      state.setting = { value: row.value, updated_at: '2026-11-05T12:00:00Z', updated_by: row.updated_by };
      return send(200, state.setting);
    }
    if (table === 'give_admin_audit_events') { state.audit.push(Array.isArray(body) ? body[0] : body); return send(201, state.audit.at(-1)); }
    if (table === 'contact_submissions') { state.contact.push(Array.isArray(body) ? body[0] : body); return send(201, []); }
    return send(404, { message: `unexpected table ${table}` });
  });
});
await new Promise((r) => stub.listen(0, '127.0.0.1', r));

process.env.SUPABASE_URL = `http://127.0.0.1:${stub.address().port}`;
process.env.SUPABASE_SERVICE_ROLE_KEY = 'stub';
process.env.JWT_SECRET = 'stub-secret';

const { requireAdmin } = await import('../middleware/requireAdmin.js');
const { getPublicWebsitePhase, getAdminWebsitePhase, putAdminWebsitePhase } = await import('../controllers/websitePhase.controller.js');
const { submitContact } = await import('../controllers/contact.controller.js');
const { publicFormThrottle } = await import('../middleware/publicFormThrottle.js');

const app = express();
app.set('trust proxy', 1);
app.use(express.json());
app.get('/api/lg/website-phase', getPublicWebsitePhase);
app.get('/api/admin/website-phase', requireAdmin, getAdminWebsitePhase);
app.put('/api/admin/website-phase', requireAdmin, putAdminWebsitePhase);
app.post('/api/contact', publicFormThrottle('contact', { max: 3 }), submitContact);
app.use((err, _req, res, _next) => res.status(500).json({ error: err.message }));
const server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
const base = `http://127.0.0.1:${server.address().port}`;

let passed = 0; let failed = 0;
const check = (name, ok, extra = '') => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` ${extra}`}`); };
const call = async (path, { method = 'GET', body, token, ip } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(ip ? { 'X-Forwarded-For': ip } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => null) };
};
const adminToken = jwt.sign({ sub: ADMIN_ID, email: 'admin@test.local', role: 'admin' }, 'stub-secret');
const nonAdminToken = jwt.sign({ sub: ADMIN_ID, role: 'customer' }, 'stub-secret');

let r = await call('/api/lg/website-phase');
check('no row: public phase defaults to PRE_LAUNCH', r.status === 200 && r.json.phase === 'PRE_LAUNCH', JSON.stringify(r));

r = await call('/api/admin/website-phase');
check('admin GET without token is 401', r.status === 401, r.status);
r = await call('/api/admin/website-phase', { method: 'PUT', body: { phase: 'LIVE', confirm: 'LIVE', owner_approved: true } });
check('admin PUT without token is 401', r.status === 401, r.status);
r = await call('/api/admin/website-phase', { method: 'PUT', token: nonAdminToken, body: { phase: 'LIVE', confirm: 'LIVE', owner_approved: true } });
check('non-admin token is 403', r.status === 403, r.status);

r = await call('/api/admin/website-phase', { method: 'PUT', token: adminToken, body: { phase: 'SOMETHING', confirm: 'SOMETHING' } });
check('unknown phase is 400', r.status === 400 && r.json.error === 'invalid_phase', JSON.stringify(r));
r = await call('/api/admin/website-phase', { method: 'PUT', token: adminToken, body: { phase: 'LIVE', owner_approved: true } });
check('LIVE without confirm is 400', r.status === 400 && r.json.error === 'confirmation_required', JSON.stringify(r));
r = await call('/api/admin/website-phase', { method: 'PUT', token: adminToken, body: { phase: 'LIVE', confirm: 'LIVE' } });
check('LIVE without owner approval is 400', r.status === 400 && r.json.error === 'owner_approval_required', JSON.stringify(r));
check('rejected calls wrote nothing', state.writes.length === 0, state.writes.join());

r = await call('/api/admin/website-phase', { method: 'PUT', token: adminToken, body: { phase: 'LIVE', confirm: 'LIVE', owner_approved: true } });
check('admin can switch to LIVE', r.status === 200 && r.json.phase === 'LIVE' && r.json.updated_by === 'admin@test.local', JSON.stringify(r));
r = await call('/api/lg/website-phase');
check('public phase is now LIVE', r.json.phase === 'LIVE', JSON.stringify(r));
check('the switch was audited with from/to', state.audit.length === 1 && state.audit[0].action === 'website_phase_changed' && state.audit[0].metadata.from === 'PRE_LAUNCH' && state.audit[0].metadata.to === 'LIVE', JSON.stringify(state.audit));
check('the switch only wrote site_settings + the audit row (no business/Gift table)', state.writes.every((t) => ['site_settings', 'give_admin_audit_events'].includes(t)), state.writes.join());

r = await call('/api/admin/website-phase', { method: 'PUT', token: adminToken, body: { phase: 'LIVE', confirm: 'LIVE', owner_approved: true } });
check('repeating the same phase writes no second audit row', r.status === 200 && state.audit.length === 1, state.audit.length);

r = await call('/api/admin/website-phase', { method: 'PUT', token: adminToken, body: { phase: 'PRE_LAUNCH', confirm: 'PRE_LAUNCH' } });
check('can switch back to PRE_LAUNCH', r.status === 200 && r.json.phase === 'PRE_LAUNCH', JSON.stringify(r));
state.setting = { value: 'garbage', updated_at: null, updated_by: null };
r = await call('/api/lg/website-phase');
check('an unknown stored value falls back to PRE_LAUNCH', r.json.phase === 'PRE_LAUNCH', JSON.stringify(r));

const form = { name: 'Test', email: 't@test.local', message: 'Hello' };
r = await call('/api/contact', { method: 'POST', ip: '10.0.0.1', body: { ...form, business_name: 'De Hoek' } });
check('contact stores the business name in the message', r.status === 200 && state.contact.at(-1).message === 'Business: De Hoek\n\nHello', JSON.stringify(state.contact));
r = await call('/api/contact', { method: 'POST', ip: '10.0.0.1', body: { ...form, website: 'spam' } });
check('contact honeypot answers 200 and stores nothing', r.status === 200 && state.contact.length === 1, state.contact.length);
r = await call('/api/contact', { method: 'POST', ip: '10.0.0.1', body: { name: '', email: 'bad', message: '' } });
check('contact validation answers 400 with field errors', r.status === 400 && r.json.errors.email && r.json.errors.name && r.json.errors.message, JSON.stringify(r));
r = await call('/api/contact', { method: 'POST', ip: '10.0.0.1', body: form });
check('contact is throttled per IP after the limit', r.status === 429, r.status);
r = await call('/api/contact', { method: 'POST', ip: '10.0.0.2', body: form });
check('another IP is not throttled', r.status === 200, r.status);

console.log(`\n${passed} passed, ${failed} failed`);
server.close(); stub.close();
process.exit(failed ? 1 : 0);
