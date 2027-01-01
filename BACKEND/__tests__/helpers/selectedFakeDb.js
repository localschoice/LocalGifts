/**
 * In-memory stand-in for migrations 277-280 (Selected · Haarlem 30 links, replies, outbox and personal offers), shared by
 * __tests__/selected.service.test.js and the local browser-test server scripts/selected-e2e-harness.test.mjs. Mirrors the SQL
 * functions' outcomes; the SQL itself is checked on PGlite by scripts/verify-selected-*-migration.mjs.
 */
import { readFileSync } from 'node:fs';

export const db = { inv: [], resp: [], outbox: [], offers: [], history: [], mails: [], users: [], assign: [], contacts: [], mailRows: [], invites: [], settings: [], audits: [], followups: [], visits: [], businesses: [], inviteOutcome: 'accepted', failIssue: false, failRpc: false, mailFails: 0, seq: 0 };
const { inv, resp, outbox, offers, history, mails, users, assign, contacts, mailRows, invites, settings, audits, followups, visits, businesses } = db;
// Test accounts (migration 279): the manager 'staff@example.com' (all) and a restricted staff member (assigned).
export const MANAGER_ID = '00000000-0000-4000-8000-000000000001';
export const STAFF_ID = '00000000-0000-4000-8000-000000000002';
const DEFAULTS = [...readFileSync(new URL('../../db/migrations/278_selected_offers.sql', import.meta.url), 'utf8')
  .matchAll(/\('([0-9]{2}-[a-z0-9-]+)', (\d+)\)/g)].map((m) => [m[1], Number(m[2])]);
export const reset = () => {
  for (const list of [inv, resp, outbox, offers, history, mails, users, assign, contacts, mailRows, invites, settings, audits, followups, visits, businesses]) list.length = 0;
  users.push({ id: MANAGER_ID, email: 'staff@example.com', selected_access: 'all', disabled_at: null }, { id: STAFF_ID, email: 'helper@example.com', selected_access: 'assigned', disabled_at: null });
  Object.assign(db, { inviteOutcome: 'accepted', failIssue: false, failRpc: false, mailFails: 0, seq: 0 });
  offers.push(...DEFAULTS.map(([slug, months]) => ({ slug, months, version: 1, talked_at: null, talked_by: null, published_for: null, published_at: null, requested_at: null, updated_at: nowIso() })));
};
const terms = (m, v) => ({ months: m, firstYearCents: (12 - m) * 825, annualCents: 9900, version: v });
// 278's trigger: a revoked / replaced / deleted link takes its released offer with it.
const unlink = (id) => {
  for (const o of offers) if (o.published_for === id) {
    Object.assign(o, { published_for: null, published_at: null, requested_at: null, version: o.version + 1 });
    history.push({ slug: o.slug, version: o.version, operation: 'revoke', months: o.months, actor: 'system', at: nowIso() });
  }
};
const nowIso = () => new Date().toISOString();
const active = (l) => l && !l.revoked_at && Date.parse(l.expires_at) > Date.now();

export const rpc = async (name, a) => {
  if (db.failRpc) return { data: null, error: new Error('db down') };
  if (name === 'lg_selected_issue') {
    if (db.failIssue) return { data: null, error: new Error('issue down') };
    for (const l of inv) if (l.slug === a.p_slug && !l.revoked_at) { l.revoked_at = nowIso(); l.revoked_by = a.p_issued_by; unlink(l.id); }
    const row = { id: `inv-${++db.seq}`, token_hash: a.p_token_hash, slug: a.p_slug, revision: a.p_revision, expires_at: a.p_expires_at, revoked_at: null, is_test: a.p_is_test, issued_by: a.p_issued_by, created_at: nowIso() };
    inv.push(row);
    return { data: row.id, error: null };
  }
  if (name === 'lg_selected_resolve') {
    const l = inv.find((x) => x.token_hash === a.p_token_hash);
    return { data: active(l) ? { id: l.id, slug: l.slug, revision: l.revision, expiresAt: l.expires_at } : null, error: null };
  }
  if (name === 'lg_selected_submit') {
    const l = inv.find((x) => x.token_hash === a.p_token_hash);
    if (!active(l) || l.revision !== a.p_revision) return { data: { status: 'inactive' }, error: null };
    const prev = resp.find((r) => r.invitation_id === l.id && r.request_id === a.p_request_id);
    if (prev) return { data: JSON.stringify(prev.payload) === JSON.stringify(a.p_payload) ? { status: 'duplicate', id: prev.id } : { status: 'conflict' }, error: null };
    const r = { id: `resp-${++db.seq}`, invitation_id: l.id, revision: l.revision, request_id: a.p_request_id, payload: a.p_payload, status: 'new', created_at: nowIso() };
    resp.push(r);
    outbox.push({ response_id: r.id, attempts: 0, available_at: nowIso(), lease_until: null, sent_at: null });
    return { data: { status: 'saved', id: r.id }, error: null };
  }
  if (name === 'lg_selected_offer_view') {
    const l = inv.find((x) => x.token_hash === a.p_token_hash && x.revision === a.p_revision);
    const o = active(l) && offers.find((x) => x.slug === l.slug && x.published_for === l.id && x.talked_at);
    return { data: o ? { ...terms(o.months, o.version), requested: !!o.requested_at } : null, error: null };
  }
  if (name === 'lg_selected_offer_change') {
    const o = offers.find((x) => x.slug === a.p_slug);
    const st = (status) => ({ data: { status }, error: null });
    if (!o) return st('unknown');
    if (o.version !== a.p_version) return st('stale');
    const l = inv.find((x) => x.id === a.p_link_id);
    if (a.p_op === 'edit') Object.assign(o, { months: a.p_months, published_for: null, published_at: null });
    else if (a.p_op === 'talk') { if (o.talked_at) return st('already_talked'); Object.assign(o, { talked_at: nowIso(), talked_by: a.p_actor }); }
    else if (a.p_op === 'publish') {
      if (!o.talked_at) return st('not_talked');
      if (!active(l) || l.slug !== a.p_slug) return st('no_link');
      if (o.published_for === l.id) return st('already_visible');
      Object.assign(o, { published_for: l.id, published_at: nowIso() });
    } else { if (!o.published_for) return st('not_visible'); Object.assign(o, { published_for: null, published_at: null }); }
    o.requested_at = null; o.version += 1;
    history.push({ slug: o.slug, version: o.version, operation: a.p_op, months: o.months, actor: a.p_actor, at: nowIso() });
    return st('ok');
  }
  if (name === 'lg_selected_offer_interest') {
    const l = inv.find((x) => x.token_hash === a.p_token_hash);
    if (!active(l) || l.revision !== a.p_revision) return { data: { status: 'inactive' }, error: null };
    const o = offers.find((x) => x.slug === l.slug);
    if (!o || o.published_for !== l.id || !o.talked_at || o.version !== a.p_version) return { data: { status: 'conflict' }, error: null };
    const prev = resp.find((r) => r.invitation_id === l.id && r.request_id === a.p_request_id);
    if (prev) return { data: prev.payload.kind === 'interest' && prev.payload.offer.version === a.p_version ? { status: 'duplicate', id: prev.id } : { status: 'conflict' }, error: null };
    if (o.requested_at) return { data: { status: 'duplicate' }, error: null };
    const r = { id: `resp-${++db.seq}`, invitation_id: l.id, revision: l.revision, request_id: a.p_request_id, payload: { kind: 'interest', offer: terms(o.months, o.version) }, status: 'new', created_at: nowIso() };
    resp.push(r);
    outbox.push({ response_id: r.id, attempts: 0, available_at: nowIso(), lease_until: null, sent_at: null });
    o.requested_at = nowIso();
    return { data: { status: 'saved', id: r.id }, error: null };
  }
  if (name === 'lg_selected_claim_outbox') {
    const due = outbox.filter((o) => !o.sent_at && Date.parse(o.available_at) <= Date.now() && (!o.lease_until || Date.parse(o.lease_until) < Date.now())).slice(0, a.p_limit);
    for (const o of due) { o.attempts += 1; o.lease_until = new Date(Date.now() + a.p_lease_seconds * 1000).toISOString(); }
    return { data: due.map((o) => ({ ...o })), error: null };
  }
  if (name === 'lg_selected_erase_contacts') {
    const slugOf = (r) => inv.find((l) => l.id === r.invitation_id)?.slug;
    const last = (slug) => Math.max(0, ...resp.filter((r) => slugOf(r) === slug).map((r) => Date.parse(r.created_at)),
      ...contacts.filter((c) => c.slug === slug).map((c) => Date.parse(c.occurred_at)),
      ...offers.filter((o) => o.slug === slug).flatMap((o) => [Date.parse(o.talked_at) || 0, Date.parse(o.requested_at) || 0]));
    const pending = new Set([...resp.filter((r) => !r.erased_at).map(slugOf), ...contacts.filter((c) => !c.erased_at).map((c) => c.slug)]);
    const slugs = a.p_slug ? [a.p_slug] : [...pending].filter((sl) => last(sl) < Date.now() - a.p_days * 86400_000);
    let replies = 0; let cs = 0;
    for (const r of resp) if (!r.erased_at && slugs.includes(slugOf(r))) { r.payload = { ...r.payload, name: '', email: '', phone: '', time: '', comment: '' }; r.staff_note = null; r.erased_at = nowIso(); replies += 1; }
    for (const c of contacts) if (!c.erased_at && slugs.includes(c.slug)) { Object.assign(c, { contact_name: null, contact_phone: null, contact_email: null, note: null, erased_at: nowIso() }); cs += 1; }
    return { data: { businesses: slugs.length, replies, contacts: cs }, error: null };
  }
  // Migration 280 (Mailbeheer).
  const latestMail = (slug) => mailRows.filter((m) => m.slug === slug).sort((x, y) => y.version - x.version)[0];
  if (name === 'lg_selected_mail_save') {
    const cur = latestMail(a.p_slug);
    if ((cur?.version ?? 0) !== a.p_version) return { data: { status: 'stale' }, error: null };
    if (cur && ['sending', 'unknown'].includes(cur.status)) return { data: { status: 'busy' }, error: null };
    if (cur?.status === 'draft') Object.assign(cur, { version: a.p_version + 1, values: a.p_values, saved_by: a.p_actor, saved_at: nowIso() });
    else mailRows.push({ slug: a.p_slug, version: a.p_version + 1, values: a.p_values, status: 'draft', saved_by: a.p_actor, saved_at: nowIso(), is_test: false, accepted_at: null });
    return { data: { status: 'ok', version: a.p_version + 1 }, error: null };
  }
  if (name === 'lg_selected_mail_claim') {
    const cur = latestMail(a.p_slug);
    if (!cur || cur.version !== a.p_version) return { data: { status: 'stale' }, error: null };
    if (!['draft', 'failed'].includes(cur.status)) return { data: { status: 'busy' }, error: null };
    Object.assign(cur, { status: 'sending', values: a.p_values, reference: a.p_reference, recipient: a.p_recipient, is_test: !!a.p_is_test,
      token_hash: a.p_token_hash, revision: a.p_revision, snapshot: a.p_snapshot, expires_at: a.p_expires_at, sent_by: a.p_actor,
      claimed_at: nowIso(), accepted_at: null, provider_id: null, error: null, finished_at: null });
    return { data: { status: 'ok' }, error: null };
  }
  if (name === 'lg_selected_mail_finish') {
    const cur = mailRows.find((m) => m.slug === a.p_slug && m.version === a.p_version);
    const st = (status) => ({ data: { status }, error: null });
    if (!cur || cur.reference !== a.p_reference || !['sending', 'unknown'].includes(cur.status)) return st('stale');
    if (a.p_status === 'failed' && cur.accepted_at) return st('already_accepted');
    if (a.p_status === 'sent' && !cur.accepted_at) return st('not_accepted');
    if (a.p_status === 'accepted') cur.accepted_at ||= nowIso(); else Object.assign(cur, { status: a.p_status, finished_at: nowIso() });
    cur.provider_id = a.p_provider_id ?? cur.provider_id; cur.error = a.p_error ?? null;
    return st('ok');
  }
  if (name === 'lg_selected_business_save') {
    // 283: optimistic version, new rows at 0, offer row for a new business, removal stops the current link.
    const st = (status, extra = {}) => ({ data: { status, ...extra }, error: null });
    if (a.p_record?.slug !== a.p_slug || !['active', 'removed'].includes(a.p_status) || !a.p_actor || (a.p_months != null && ![3, 6, 9, 12].includes(a.p_months))) return st('invalid');
    const cur = businesses.find((b) => b.slug === a.p_slug);
    let version;
    if (a.p_version === 0) {
      if (cur) return st('exists');
      businesses.push({ slug: a.p_slug, record: structuredClone(a.p_record), status: a.p_status, replaced_by: a.p_replaced_by, version: 1, updated_at: nowIso(), updated_by: a.p_actor });
      version = 1;
    } else {
      if (!cur || cur.version !== a.p_version) return st('stale');
      Object.assign(cur, { record: structuredClone(a.p_record), status: a.p_status, replaced_by: a.p_replaced_by, version: cur.version + 1, updated_at: nowIso(), updated_by: a.p_actor });
      version = cur.version;
    }
    if (a.p_months != null && !offers.some((o) => o.slug === a.p_slug)) offers.push({ slug: a.p_slug, months: a.p_months, version: 1, talked_at: null, talked_by: null, published_for: null, published_at: null, requested_at: null, updated_at: nowIso() });
    if (a.p_status === 'removed') for (const l of inv) if (l.slug === a.p_slug && !l.revoked_at) { l.revoked_at = nowIso(); l.revoked_by = a.p_actor; unlink(l.id); }
    return st('ok', { version });
  }
  if (name === 'lg_selected_note_visit') {
    // 282: one row per tab (visit key); the same tab again only moves last_at; at most 30 new visits per link per hour.
    if (!/^[a-zA-Z0-9_-]{16,100}$/.test(String(a.p_visit_key || ''))) return { data: 'inactive', error: null };
    const link = inv.find((l) => l.token_hash === a.p_token_hash && active(l));
    if (!link) return { data: 'inactive', error: null };
    const seen = visits.find((v) => v.invitation_id === link.id && v.visit_key === a.p_visit_key);
    if (seen) { seen.last_at = nowIso(); return { data: 'seen', error: null }; }
    const hourAgo = new Date(Date.now() - 3600_000).toISOString();
    if (visits.filter((v) => v.invitation_id === link.id && v.first_at > hourAgo).length >= 30) return { data: 'limited', error: null };
    visits.push({ id: `v-${String(++db.seq).padStart(8, '0')}`, invitation_id: link.id, visit_key: a.p_visit_key, first_at: nowIso(), last_at: nowIso() });
    return { data: 'counted', error: null };
  }
  throw new Error(`unexpected rpc ${name}`);
};

const tables = () => ({ lg_selected_invitations: inv, lg_selected_responses: resp, lg_selected_outbox: outbox, lg_selected_offers: offers, lg_selected_offer_history: history, admin_users: users, lg_selected_assignments: assign, lg_selected_contacts: contacts, lg_selected_mail: mailRows, site_settings: settings, give_admin_audit_events: audits, lg_selected_followups: followups, lg_selected_visits: visits, lg_selected_businesses: businesses });
export class Q {
  constructor(t) { this.t = t; this.f = []; this.op = 'select'; }
  select(cols, opts) { this.cols = cols; this.head = opts?.head; if (this.op === 'select') this.op = 'select'; this.ret = true; return this; }
  eq(c, v) { if (c === 'invitation.slug') this.f.push((r) => inv.find((l) => l.id === r.invitation_id)?.slug === v); else this.f.push((r) => r[c] === v); return this; }
  is(c, v) { this.f.push((r) => (r[c] ?? null) === v); return this; }
  not(c, op, v) { if (op !== 'is') throw new Error('unsupported not'); this.f.push((r) => (r[c] ?? null) !== v); return this; }
  in(c, vs) { this.f.push((r) => vs.includes(r[c])); return this; }
  gte(c, v) { this.f.push((r) => r[c] >= v); return this; }
  gt(c, v) { this.f.push((r) => r[c] > v); return this; }
  order(c, o) { this.sort = [c, o?.ascending !== false]; return this; }
  limit(n) { this.max = n; return this; }
  update(p) { this.op = 'update'; this.patch = p; return this; }
  delete() { this.op = 'delete'; return this; }
  insert(rows) { this.op = 'insert'; this.rows = [].concat(rows); return this; }
  maybeSingle() { this.one = true; return this; }
  single() { this.one = true; return this; }
  // site_settings (contact details, page texts): upsert on `key`.
  upsert(row, opts) { this.op = 'upsert'; this.rows = [].concat(row); this.conflict = opts?.onConflict; return this; }
  then(res, rej) {
    const list = tables()[this.t];
    if (this.op === 'insert' && this.t === 'lg_selected_followups') {
      // 281: one 'sending' follow-up per business (partial unique index).
      if (this.rows.some((r) => r.status === 'sending' && followups.some((f) => f.slug === r.slug && f.status === 'sending'))) {
        return Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate key' } }).then(res, rej);
      }
      const added = this.rows.map((r) => ({ id: `f-${++db.seq}`, created_at: nowIso(), finished_at: null, provider_id: null, error: null, ...r }));
      followups.push(...added);
      return Promise.resolve({ data: this.one ? added[0] : added, error: null }).then(res, rej);
    }
    if (this.op === 'insert') {
      const added = this.rows.map((r) => ({ ...(this.t === 'lg_selected_contacts' ? { id: `c-${++db.seq}`, erased_at: null, created_at: nowIso() } : {}), ...r }));
      list.push(...added);
      return Promise.resolve({ data: added, error: null }).then(res, rej);
    }
    if (this.op === 'upsert') {
      const out = this.rows.map((r) => {
        const hit = list.find((x) => x[this.conflict] === r[this.conflict]);
        const row = Object.assign(hit || {}, structuredClone(r), { updated_at: nowIso() });
        if (!hit) list.push(row);
        return structuredClone(row);
      });
      return Promise.resolve({ data: this.one ? out[0] : out, error: null }).then(res, rej);
    }
    let rows = list.filter((r) => this.f.every((fn) => fn(r)));
    if (this.op === 'update') rows.forEach((r) => { const was = r.revoked_at; Object.assign(r, this.patch); if (this.t === 'lg_selected_invitations' && !was && r.revoked_at) unlink(r.id); });
    if (this.op === 'delete') {
      for (const r of rows) list.splice(list.indexOf(r), 1);
      if (this.t === 'lg_selected_invitations') {
        const ids = new Set(rows.map((r) => r.id));
        ids.forEach(unlink);
        for (const v of [...visits]) if (ids.has(v.invitation_id)) visits.splice(visits.indexOf(v), 1); // 282: ON DELETE CASCADE
        for (const r of [...resp]) if (ids.has(r.invitation_id)) { resp.splice(resp.indexOf(r), 1); const o = outbox.findIndex((x) => x.response_id === r.id); if (o >= 0) outbox.splice(o, 1); }
      }
    }
    if (this.sort) { const [c, asc] = this.sort; rows = [...rows].sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (asc ? 1 : -1)); }
    if (this.max != null) rows = rows.slice(0, this.max);
    if (this.cols && this.cols.includes('invitation:')) rows = rows.map((r) => ({ ...r, invitation: inv.find((l) => l.id === r.invitation_id) }));
    const out = this.head ? { count: rows.length, data: null, error: null } : { data: this.one ? rows[0] ?? null : rows, error: null };
    return Promise.resolve(out).then(res, rej);
  }
}
export const from = (t) => new Q(t);
export async function sendMail(m) {
  if (db.mailFails > 0) { db.mailFails -= 1; throw new Error('mail down'); }
  mails.push(m);
  return { messageId: 'x' };
}
// Mailbeheer's Resend call (lib/email.js sendSelectedInvitationEmail): records the email, answers with db.inviteOutcome.
export async function sendInvitation(m) {
  invites.push(m);
  const outcome = db.inviteOutcome;
  if (outcome === 'accepted') return { outcome, id: `re_${++db.seq}` };
  return { outcome, error: outcome === 'rejected' ? 'validation_error: invalid to' : 'timeout' };
}
reset();
