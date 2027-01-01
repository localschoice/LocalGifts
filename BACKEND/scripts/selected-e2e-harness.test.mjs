/**
 * scripts/selected-e2e-harness.test.mjs - local test server for the Selected · Haarlem 30 browser check (local-gifts/scripts/verify-selected-haarlem.mjs).
 * The real Selected routes and controllers on Express, with migrations 277-280 replaced by an in-memory stand-in: nothing reaches a real
 * database or mail service. Admin helper endpoints have no auth: local use only, never deploy.
 *   PORT=3998 SELECTED_ORIGIN=http://localhost:3191 node --test --experimental-test-module-mocks scripts/selected-e2e-harness.test.mjs
 */
import test, { mock } from 'node:test';
process.env.SUPABASE_URL ??= 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'stub';
process.env.SUPABASE_PUBLISHABLE_KEY ??= 'stub';
process.env.SELECTED_ORIGIN = process.env.SELECTED_ORIGIN || 'http://localhost:3191';
process.env.JWT_SECRET ??= 'harness-secret';
// ── in-memory migrations 277 + 278 (shared with the backend tests) ─────────────
const fake = await import('../__tests__/helpers/selectedFakeDb.js');
const { db } = fake;
const { inv, resp, outbox, offers, mails } = db;
mock.module('../config/supabaseAdmin.js', { defaultExport: { from: fake.from, rpc: fake.rpc } });
mock.module('../services/rateLimit.service.js', { namedExports: { checkRateLimit: async () => ({ locked: false }), recordFailure: async () => {}, recordSuccess: async () => {} } });
mock.module('../lib/email.js', { namedExports: { sendLgSelectedReplyEmail: fake.sendMail, sendSelectedInvitationEmail: fake.sendInvitation } });

const { default: express } = await import('express');
const ctrl = await import('../controllers/lg.selected.controller.js');
const svc = await import('../services/lg.selected.service.js');
const selectedRouter = (await import('../routes/selected.js')).default;
const { selectedRegistryMiddleware } = await import('../services/lg.selected.businesses.service.js');
const siteContent = await import('../controllers/siteContent.controller.js');
const websitePhase = await import('../controllers/websitePhase.controller.js');
const app = express();
app.set('trust proxy', true);
app.use(express.json());
// POST /admin/as/staff | /admin/as/manager switches the signed-in account (migration 279 staff access).
let as = 'manager';
app.post('/admin/as/:who', (req, res) => { as = req.params.who; res.json({ as }); });
app.use((req, _res, next) => { req.admin = as === 'staff' ? { sub: fake.STAFF_ID, email: 'helper@example.com' } : { sub: fake.MANAGER_ID, email: 'staff@example.com' }; next(); });
app.use('/selected', selectedRouter);
// Live business list (migration 283), as routes/admin.js does for the Selected Admin routes.
app.use('/admin', selectedRegistryMiddleware);
app.get('/admin/businesses', ctrl.adminBusinesses);
app.post('/admin/businesses', ctrl.adminChangeBusiness);
app.get('/admin/selected', ctrl.adminList);
app.post('/admin/selected/:slug/link', ctrl.adminIssue);
app.post('/admin/selected/links/:id/revoke', ctrl.adminRevoke);
app.get('/admin/selected/:slug/preview', ctrl.adminPreview);
app.post('/admin/selected/:slug/offer', ctrl.adminChangeOffer);
app.get('/admin/selected/:slug/offer-history', ctrl.adminOfferHistory);
app.get('/admin/replies', ctrl.adminReplies);
app.patch('/admin/replies/:id', ctrl.adminUpdateReply);
app.delete('/admin/test-data', ctrl.adminDeleteTestData);
app.post('/admin/selected/:slug/contacts', ctrl.adminRecordContact);
app.post('/admin/selected/:slug/erase-contacts', ctrl.adminEraseContacts);
app.get('/admin/team', ctrl.adminTeam);
app.put('/admin/team/:adminId', ctrl.adminSetTeamMember);
// Mailbeheer (migration 280).
app.get('/admin/mail/:slug', ctrl.adminMailLoad);
app.put('/admin/mail/:slug', ctrl.adminMailSave);
app.post('/admin/mail/:slug/preview', ctrl.adminMailPreview);
app.get('/admin/mail/:slug/page-preview', ctrl.adminMailPagePreview);
app.post('/admin/mail/:slug/send', ctrl.adminMailSend);
app.post('/admin/mail/:slug/reconcile', ctrl.adminMailReconcile);
app.get('/admin/mail/:slug/follow-up', ctrl.adminFollowUpState);
app.post('/admin/mail/:slug/follow-up/preview', ctrl.adminFollowUpPreview);
app.post('/admin/mail/:slug/follow-up/send', ctrl.adminFollowUpSend);
app.post('/admin/mail/:slug/follow-up/reconcile', ctrl.adminFollowUpReconcile);
// Contact details + Selected page texts (client brief 31 Dec 2026), and the public website settings the Coming Soon page reads.
app.get('/admin/site-contact', siteContent.getAdminSiteContact);
app.put('/admin/site-contact', siteContent.putAdminSiteContact);
app.get('/admin/page-texts', siteContent.getAdminSelectedPageTexts);
app.put('/admin/page-texts', siteContent.putAdminSelectedPageTexts);
app.get('/api/lg/website-phase', websitePhase.getPublicWebsitePhase);
// Test helpers: the emails "sent" (no real mail service), and the next answer of the mail service (accepted / rejected / unknown).
app.get('/admin/invites', (_req, res) => res.json(db.invites.map((m) => ({ to: m.to, subject: m.subject, html: m.html, fromName: m.fromName, attachments: m.attachments.length }))));
app.post('/admin/invite-outcome/:o', (req, res) => { db.inviteOutcome = req.params.o; res.json({ outcome: db.inviteOutcome }); });
app.post('/admin/age/:slug/:days', (req, res) => {
  const t = new Date(Date.now() - Number(req.params.days) * 86400_000).toISOString();
  for (const c of db.contacts) if (c.slug === req.params.slug) c.occurred_at = t;
  res.json({ ok: true });
});
app.post('/admin/retention', async (_req, res) => res.json(await svc.eraseInactiveContacts()));
app.get('/admin/state', (_req, res) => res.json({ responses: resp.length, outbox: outbox.length, inv: inv.map((l) => ({ id: l.id, slug: l.slug, revoked: !!l.revoked_at })), payloads: resp.map((r) => r.payload), offers: offers.filter((o) => o.talked_at || o.version > 1), contacts: db.contacts, assign: db.assign, users: db.users, visits: db.visits.map((v) => ({ ...v, slug: inv.find((l) => l.id === v.invitation_id)?.slug })) }));
app.post('/admin/expire/:slug', (req, res) => { for (const l of inv) if (l.slug === req.params.slug) l.expires_at = new Date(Date.now() - 1000).toISOString(); res.json({ ok: true }); });
app.post('/admin/fail/:on', (req, res) => { db.failRpc = req.params.on === '1'; res.json({ failRpc: db.failRpc }); });
app.post('/admin/deliver', async (_req, res) => res.json(await svc.deliverSelectedNotifications()));
app.get('/admin/mails', (_req, res) => res.json(mails));
test('harness', () => new Promise((resolve) => {
  const srv = app.listen(Number(process.env.PORT || 3998), '127.0.0.1', () => console.log('HARNESS_READY'));
  process.on('SIGTERM', () => { srv.close(); resolve(); });
}));
