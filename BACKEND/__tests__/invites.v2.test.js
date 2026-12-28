/**
 * Invite V2 FINAL (client package 1 Dec 2026, migration 264): organiser-only access, unguessable tokens, RSVP without account (personal
 * edit token, edit never duplicates), deadline / event-day / cancellation closing, totals, validation and the per-invitation Wishlist link
 * (consent, per-invitation revoke, global revoke, no revival). The SQL itself is checked on PGlite by scripts/verify-invites-migration.mjs.
 * Run: node --test --experimental-test-module-mocks __tests__/invites.v2.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from './helpers/voucherHarness.js';

const I = await import('../services/lg.invites.service.js');
const W = await import('../services/lg.wishlist.service.js');
const IW = await import('../services/lg.inviteWishlist.service.js');
const controller = await import('../controllers/lg.invites.controller.js');

const ME = 'cust-me';
const OTHER = 'cust-other';
const NOW = new Date('2026-12-01T10:00:00Z');
const code = async (fn) => { try { await fn(); return 'ok'; } catch (e) { return e.code; } };

const body = (extra = {}) => ({
  title: 'Verjaardag Bas',
  format_key: 'verjaardag',
  locale: 'nl',
  front: { mode: 'color', bg_color: '#F9E1DC', lines: [{ text: 'Samen mijn', font: 'italic', size: 38, color: '#3A1F1D' }] },
  message: 'Kom je ook?',
  sender_name: 'Bas',
  event_date: '2026-12-19',
  start_time: '19:00',
  address: 'Grote Markt 2, Haarlem',
  lat: 52.38, lng: 4.63,
  emoji: '🎉',
  ...extra,
});

beforeEach(() => {
  db.reset();
  db.seed('profiles', [{ id: ME, name: 'Bas Jansen', email: 'bas@example.com' }, { id: OTHER, name: 'Eva', email: 'eva@example.com' }]);
});

test('create: high-entropy share token, organiser sees it; another account gets the same 404 as an unknown id everywhere', async () => {
  const inv = await I.createInvite(ME, body());
  assert.match(inv.token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(inv.customer_id, undefined, 'never echoes the account id');
  assert.equal((await I.listMyInvites(ME, NOW)).invites.length, 1);
  assert.equal((await I.listMyInvites(OTHER, NOW)).invites.length, 0);
  for (const fn of [
    () => I.getMyInvite(OTHER, inv.id),
    () => I.updateInvite(OTHER, inv.id, { title: 'x' }),
    () => I.cancelInvite(OTHER, inv.id),
    () => I.deleteResponse(OTHER, inv.id, 'r1'),
    () => I.getMyInvite(ME, 'unknown-id'),
  ]) assert.equal(await code(fn), 'not_found');
  assert.equal(db.rows('lg_invitations')[0].status, 'active', 'nothing changed by the foreign calls');
});

test('public payload: card, details and RSVP state only; no account id, email or responses; unknown / malformed token = 404', async () => {
  const inv = await I.createInvite(ME, body({ rsvp_enabled: true }));
  await I.submitResponse(inv.token, { name: 'Sophie', status: 'yes' }, NOW);
  const pub = await I.getPublicInvite(inv.token, NOW);
  const text = JSON.stringify(pub);
  for (const forbidden of ['cust-me', 'bas@example.com', 'Sophie', 'customer_id', '"id"']) assert.ok(!text.includes(forbidden), forbidden);
  assert.equal(pub.title, 'Verjaardag Bas');
  assert.equal(pub.rsvp.enabled, true);
  assert.equal(pub.rsvp.open_new, true);
  assert.equal(await code(() => I.getPublicInvite('short', NOW)), 'invite_not_found');
  assert.equal(await code(() => I.getPublicInvite('A'.repeat(43), NOW)), 'invite_not_found');
});

test('RSVP off by default: no responses accepted, public shows it disabled', async () => {
  const inv = await I.createInvite(ME, body());
  assert.equal(inv.rsvp_enabled, false);
  assert.equal((await I.getPublicInvite(inv.token, NOW)).rsvp.enabled, false);
  assert.equal(await code(() => I.submitResponse(inv.token, { name: 'A', status: 'yes' }, NOW)), 'rsvp_disabled');
});

test('respond: name required, no email; personal edit token stored only as a hash; editing updates the same row, never a duplicate', async () => {
  const inv = await I.createInvite(ME, body({ rsvp_enabled: true }));
  assert.equal(await code(() => I.submitResponse(inv.token, { name: '  ', status: 'yes' }, NOW)), 'name_required');
  assert.equal(await code(() => I.submitResponse(inv.token, { name: 'Sophie', status: 'perhaps' }, NOW)), 'invalid_status');
  const r = await I.submitResponse(inv.token, { name: 'Sophie', status: 'maybe', email: 'x@y.z' }, NOW);
  assert.match(r.edit_token, /^[A-Za-z0-9_-]{43}$/);
  const stored = db.rows('lg_invitation_responses');
  assert.equal(stored.length, 1);
  assert.equal(stored[0].edit_token_hash, I.hashToken(r.edit_token));
  assert.ok(!JSON.stringify(stored).includes(r.edit_token), 'raw token never stored');
  assert.equal(stored[0].email, undefined, 'no email kept');
  const edited = await I.updateOwnResponse(inv.token, r.edit_token, { status: 'yes', name: 'Sophie J.' }, NOW);
  assert.equal(edited.response.status, 'yes');
  await I.updateOwnResponse(inv.token, r.edit_token, { status: 'no' }, NOW);
  assert.equal(db.rows('lg_invitation_responses').length, 1, 'still one response');
  assert.equal(db.rows('lg_invitation_responses')[0].name, 'Sophie J.');
  assert.equal((await I.getOwnResponse(inv.token, r.edit_token)).response.status, 'no');
  assert.equal(await code(() => I.updateOwnResponse(inv.token, 'B'.repeat(43), { status: 'yes' }, NOW)), 'response_not_found');
  // the edit token only works for its own invitation
  const other = await I.createInvite(OTHER, body({ rsvp_enabled: true }));
  assert.equal(await code(() => I.updateOwnResponse(other.token, r.edit_token, { status: 'yes' }, NOW)), 'response_not_found');
  assert.equal(await code(() => I.getOwnResponse(other.token, r.edit_token)), 'response_not_found');
});

test('totals: counts per status, confirmed people separately; extra guests only count when allowed and only for Yes', async () => {
  const inv = await I.createInvite(ME, body({ rsvp_enabled: true }));
  await I.submitResponse(inv.token, { name: 'A', status: 'yes', guests: 4 }, NOW);
  await I.submitResponse(inv.token, { name: 'B', status: 'maybe', guests: 3 }, NOW);
  await I.submitResponse(inv.token, { name: 'C', status: 'no' }, NOW);
  let d = await I.getMyInvite(ME, inv.id, NOW);
  assert.deepEqual(d.totals, { yes: 1, maybe: 1, no: 1, total: 3, confirmed_guests: 1 });
  assert.ok(d.responses.every((r) => r.guests === 1), 'guests forced to 1 while not allowed');
  await I.updateInvite(ME, inv.id, { rsvp_allow_guests: true });
  const r = await I.submitResponse(inv.token, { name: 'D', status: 'yes', guests: 3 }, NOW);
  await I.submitResponse(inv.token, { name: 'E', status: 'maybe', guests: 5 }, NOW);
  d = await I.getMyInvite(ME, inv.id, NOW);
  assert.equal(d.totals.yes, 2);
  assert.equal(d.totals.confirmed_guests, 1 + 3);
  assert.equal(d.responses.find((x) => x.name === 'E').guests, 1, 'a Maybe never carries extra people');
  await I.updateOwnResponse(inv.token, r.edit_token, { guests: 99 }, NOW);
  assert.equal(db.rows('lg_invitation_responses').find((x) => x.name === 'D').guests, I.MAX_GUESTS, 'capped');
});

test('closing: after the deadline new responses close but the own edit still works; event day over or cancelled closes everything', async () => {
  const inv = await I.createInvite(ME, body({ rsvp_enabled: true, rsvp_deadline: '2026-12-10' }));
  const r = await I.submitResponse(inv.token, { name: 'A', status: 'yes' }, NOW);
  const afterDeadline = new Date('2026-12-11T09:00:00Z');
  assert.equal(await code(() => I.submitResponse(inv.token, { name: 'B', status: 'yes' }, afterDeadline)), 'responses_closed');
  assert.equal((await I.updateOwnResponse(inv.token, r.edit_token, { status: 'maybe' }, afterDeadline)).response.status, 'maybe');
  const pub = await I.getPublicInvite(inv.token, afterDeadline);
  assert.equal(pub.rsvp.open_new, false);
  assert.equal(pub.rsvp.closed_reason, 'deadline');
  // the deadline day itself is still open (Europe/Amsterdam)
  assert.equal((await I.getPublicInvite(inv.token, new Date('2026-12-10T22:30:00Z'))).rsvp.open_new, true);
  const afterEvent = new Date('2026-12-20T09:00:00Z');
  assert.equal(await code(() => I.updateOwnResponse(inv.token, r.edit_token, { status: 'no' }, afterEvent)), 'responses_closed');
  assert.equal((await I.getPublicInvite(inv.token, afterEvent)).lifecycle, 'past');
  await I.cancelInvite(ME, inv.id);
  assert.equal(await code(() => I.updateOwnResponse(inv.token, r.edit_token, { status: 'no' }, NOW)), 'responses_closed');
  assert.equal(await code(() => I.submitResponse(inv.token, { name: 'C', status: 'no' }, NOW)), 'responses_closed');
  const cancelled = await I.getPublicInvite(inv.token, NOW);
  assert.equal(cancelled.lifecycle, 'cancelled', 'the cancellation is visible through the same link');
  assert.equal(cancelled.rsvp.closed_reason, 'cancelled');
  assert.equal(await code(() => I.updateInvite(ME, inv.id, { title: 'Nieuw' })), 'invite_cancelled');
});

test('edit keeps the same link; organiser corrects and deletes responses; a guest token cannot touch the organiser routes', async () => {
  const inv = await I.createInvite(ME, body({ rsvp_enabled: true }));
  const updated = await I.updateInvite(ME, inv.id, { title: 'Verjaardag Bas (nieuw)', start_time: '20:00' });
  assert.equal(updated.token, inv.token);
  assert.equal(updated.start_time, '20:00');
  assert.equal(updated.message, 'Kom je ook?', 'partial update keeps the other fields');
  await I.submitResponse(inv.token, { name: 'Lisa', status: 'maybe' }, NOW);
  const rid = db.rows('lg_invitation_responses')[0].id;
  let d = await I.correctResponse(ME, inv.id, rid, { status: 'yes', name: 'Lisa B.' });
  assert.equal(d.responses[0].status, 'yes');
  assert.equal(d.responses[0].name, 'Lisa B.');
  assert.equal(await code(() => I.correctResponse(OTHER, inv.id, rid, { status: 'no' })), 'not_found');
  const foreign = await I.createInvite(OTHER, body());
  assert.equal(await code(() => I.correctResponse(ME, foreign.id, rid, { status: 'no' })), 'not_found');
  d = await I.deleteResponse(ME, inv.id, rid);
  assert.equal(d.responses.length, 0);
  assert.equal(db.rows('lg_invitation_responses').length, 0);
});

test('validation: max six lines, one of the ten emoji, own-storage photos only, deadline not after the event', async () => {
  const lines = Array.from({ length: 7 }, () => ({ text: 'x', font: 'sans', size: 20, color: '#000000' }));
  assert.equal(await code(() => I.createInvite(ME, body({ front: { mode: 'color', bg_color: '#FFFFFF', lines } }))), 'too_many_lines');
  assert.equal(await code(() => I.createInvite(ME, body({ emoji: '💩' }))), 'invalid_emoji');
  assert.equal(await code(() => I.createInvite(ME, body({ title: '' }))), 'title_required');
  assert.equal(await code(() => I.createInvite(ME, body({ front: { mode: 'photo', photo_url: 'https://evil.example/x.jpg', lines: [] } }))), 'invalid_photo');
  assert.equal(await code(() => I.createInvite(ME, body({ front: { mode: 'photo', lines: [] } }))), 'photo_required');
  const okPhoto = 'https://127.0.0.1:9/storage/v1/object/public/location-images/invites/cust-me/1.jpg';
  const p = await I.createInvite(ME, body({ front: { mode: 'photo', photo_url: okPhoto, bg_color: 'red', lines: [{ text: 'a', font: 'comic', size: 500, color: 'blue' }] } }));
  assert.deepEqual(p.front.lines[0], { text: 'a', font: 'sans', size: 72, color: '#3A1F1D' });
  assert.equal(p.front.bg_color, '#F7F1E8');
  assert.equal(await code(() => I.createInvite(ME, body({ rsvp_enabled: true, rsvp_deadline: '2026-12-25' }))), 'deadline_after_event');
  const noAddress = await I.createInvite(ME, body({ address: '' }));
  assert.equal(noAddress.lat, null, 'coordinates only with an address');
});

test('format library: falls back to the bundled defaults (nine featured moments, in the brief order) without the table', async () => {
  const formats = await I.listFormats();
  const featured = formats.filter((f) => f.featured).map((f) => f.label_nl);
  assert.deepEqual(featured, ['Verjaardag', 'Samen tafelen', 'Samen eropuit', 'Feest & borrel', 'Jubileum', 'Liefde', 'Mijlpaal', 'Feestdagen', 'Zomaar samen']);
  assert.ok(formats.every((f) => f.lines_nl.length <= I.MAX_LINES && f.lines_en.length <= I.MAX_LINES));
});

test('Wishlist: consent required; own link per invitation resolves to the shared Wishlist; disable / cancel revoke only that invitation', async () => {
  const a = await I.createInvite(ME, body());
  const b = await I.createInvite(ME, body({ title: 'Tweede' }));
  const inv = (x) => ({ id: x.id, status: 'active' });
  assert.equal(await code(() => IW.enableInviteWishlist(inv(a), ME, {})), 'consent_required');
  const la = await IW.enableInviteWishlist(inv(a), ME, { consent: true });
  const lb = await IW.enableInviteWishlist(inv(b), ME, { consent: true });
  assert.notEqual(la.token, lb.token);
  const global = (await W.getWishlist(ME)).share;
  assert.equal(global.active, true, 'consent switched sharing on');
  assert.notEqual(la.token, global.token, 'the invitation has its own token');
  assert.equal((await W.getSharedWishlist(la.token)).first_name, 'Bas', 'same payload as the global share');
  assert.equal((await I.getPublicInvite(a.token, NOW)).wishlist.token, la.token);
  // disable on A: A's link dies, B and the global share keep working
  await IW.revokeInviteWishlistLinks(a.id);
  assert.equal(await code(() => W.getSharedWishlist(la.token)), 'wishlist_unavailable');
  assert.equal((await I.getPublicInvite(a.token, NOW)).wishlist, null);
  assert.ok(await W.getSharedWishlist(lb.token));
  assert.ok(await W.getSharedWishlist(global.token));
  // re-enabling needs consent again and creates a NEW token; the old one stays dead
  const la2 = await IW.enableInviteWishlist(inv(a), ME, { consent: true });
  assert.notEqual(la2.token, la.token);
  assert.equal(await code(() => W.getSharedWishlist(la.token)), 'wishlist_unavailable');
  // cancelling B revokes B's link only
  await I.cancelInvite(ME, b.id);
  assert.equal(await code(() => W.getSharedWishlist(lb.token)), 'wishlist_unavailable');
  assert.ok(await W.getSharedWishlist(la2.token));
});

test('Wishlist: global deactivation revokes access through every invitation; sharing again never revives the old invitation links', async () => {
  const a = await I.createInvite(ME, body());
  const la = await IW.enableInviteWishlist({ id: a.id, status: 'active' }, ME, { consent: true });
  await W.revokeShare(ME);
  assert.equal(await code(() => W.getSharedWishlist(la.token)), 'wishlist_unavailable');
  const owner = await I.getMyInvite(ME, a.id, NOW);
  assert.equal(owner.wishlist.enabled, true);
  assert.equal(owner.wishlist.active, false);
  assert.equal(owner.wishlist.globally_revoked, true);
  assert.equal((await I.getPublicInvite(a.token, NOW)).wishlist, null, 'no wishes exposed through the invitation');
  await W.activateShare(ME); // the owner shares again (a new global token)
  assert.equal(await code(() => W.getSharedWishlist(la.token)), 'wishlist_unavailable', 'old invitation link stays revoked');
  const again = await IW.enableInviteWishlist({ id: a.id, status: 'active' }, ME, { consent: true });
  assert.notEqual(again.token, la.token);
  assert.ok(await W.getSharedWishlist(again.token));
  assert.equal(db.rows('lg_invitation_wishlist_links').filter((l) => !l.revoked_at).length, 1, 'one active link per invitation');
});

test('controller: public reads are no-store + noindex; guest edit token travels in a header; organiser routes use the session customer', async () => {
  // The controller uses the real clock, so the event must lie in the future (a fixed date made this test fail once it had passed).
  const future = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const inv = await I.createInvite(ME, body({ rsvp_enabled: true, event_date: future }));
  const resOf = () => {
    const res = { headers: {}, statusCode: 200, body: null };
    res.set = (k, v) => { res.headers[k] = v; return res; };
    res.status = (s) => { res.statusCode = s; return res; };
    res.json = (b) => { res.body = b; return res; };
    return res;
  };
  let res = resOf();
  await controller.getPublic({ params: { token: inv.token } }, res);
  assert.equal(res.statusCode, 200);
  assert.match(res.headers['X-Robots-Tag'], /noindex/);
  assert.match(res.headers['Cache-Control'], /no-store/);
  res = resOf();
  await controller.postResponse({ params: { token: inv.token }, body: { name: 'Mark', status: 'no' } }, res);
  assert.equal(res.statusCode, 201);
  const editToken = res.body.edit_token;
  res = resOf();
  await controller.putOwnResponse({ params: { token: inv.token }, body: { status: 'yes' }, get: (h) => (h.toLowerCase() === 'x-invite-response-token' ? editToken : undefined) }, res);
  assert.equal(res.body.response.status, 'yes');
  res = resOf();
  await controller.getMine({ params: { id: inv.id }, customer: { customerId: OTHER } }, res);
  assert.equal(res.statusCode, 404);
});

test('RSVP retention (28 Dec 2026): undated max 12 months, 30 days after the event, 30 days after cancelling; shown to guests and organiser', async () => {
  const dated = await I.createInvite(ME, body({ rsvp_enabled: true, event_date: '2026-12-19' }));
  const undated = await I.createInvite(ME, body({ rsvp_enabled: true, event_date: null }));
  const cancelled = await I.createInvite(ME, body({ rsvp_enabled: true, event_date: null }));
  const pubDated = await I.getPublicInvite(dated.token, NOW);
  assert.deepEqual(pubDated.rsvp.retention, { kind: 'after_event', days: 30, until: '2027-01-18' });
  assert.deepEqual((await I.getPublicInvite(undated.token, NOW)).rsvp.retention, { kind: 'undated', months: 12 });
  assert.deepEqual((await I.getMyInvite(ME, undated.id, NOW)).rsvp_retention, { kind: 'undated', months: 12 });
  for (const inv of [dated, undated, cancelled]) await I.submitResponse(inv.token, { name: 'Sophie', status: 'yes' }, NOW);
  await I.cancelInvite(ME, cancelled.id);
  const resp = (inv) => db.rows('lg_invitation_responses').filter((r) => r.invitation_id === inv.id);
  const cancelledRow = db.rows('lg_invitations').find((r) => r.id === cancelled.id);
  const undatedResp = resp(undated)[0];
  // Day after the event + 29 days: everything kept.
  cancelledRow.cancelled_at = '2026-12-01T10:00:00.000Z';
  undatedResp.created_at = '2026-01-10T10:00:00.000Z';
  let r = await I.purgeExpiredRsvpResponses(new Date('2026-12-30T10:00:00Z'));
  assert.equal(r.total, 0); assert.equal(resp(dated).length, 1); assert.equal(resp(cancelled).length, 1); assert.equal(resp(undated).length, 1);
  // 31 days after the event / cancellation, and an undated response older than 12 months: all deleted.
  r = await I.purgeExpiredRsvpResponses(new Date('2027-01-20T10:00:00Z'));
  assert.deepEqual(r, { after_event: 1, after_cancel: 1, undated: 1, total: 3 });
  assert.equal(db.rows('lg_invitation_responses').length, 0);
  assert.equal(db.rows('lg_invitations').length, 3, 'invitations themselves stay');
});

test('RSVP retention: an undated response younger than 12 months stays', async () => {
  const undated = await I.createInvite(ME, body({ rsvp_enabled: true, event_date: null }));
  await I.submitResponse(undated.token, { name: 'Sophie', status: 'yes' }, NOW);
  db.rows('lg_invitation_responses')[0].created_at = '2026-03-01T10:00:00.000Z';
  assert.equal((await I.purgeExpiredRsvpResponses(new Date('2027-02-28T10:00:00Z'))).total, 0);
  assert.equal((await I.purgeExpiredRsvpResponses(new Date('2027-03-02T10:00:00Z'))).undated, 1);
});
