/**
 * __tests__/helpers/fakeSupabase.js
 *
 * In-memory stand-in for @supabase/supabase-js used by the A4 HTTP tests: nothing here can reach a network. It implements just the query
 * builder calls these routes use, the unique rules from migrations 202/203, and lg_menu_review_decide. The real SQL (triggers, atomicity)
 * is exercised separately on real Postgres by scripts/verify-a4-migrations.mjs.
 */
import { randomUUID } from 'node:crypto';

export function createFakeSupabase() {
  const tables = {};
  const storageCalls = [];
  const rows = (name) => { tables[name] ??= []; return tables[name]; };

  const embed = (table, row) => {
    const out = { ...row };
    if (table === 'locations') {
      out.partner = rows('partners').find((p) => p.id === row.partner_id) ?? null;
      out.city = null;
      out.location_special_dates = rows('location_special_dates').filter((d) => d.location_id === row.id);
    }
    if (table === 'lg_menu_revisions') {
      const location = rows('locations').find((l) => l.id === row.location_id);
      out.location = location ? embed('locations', location) : null;
    }
    return out;
  };

  const violates = (table, candidate, self) => {
    const others = rows(table).filter((r) => r !== self);
    if (table === 'lg_menu_revisions') {
      return ['DRAFT', 'IN_REVIEW'].includes(candidate.status) && others.some((r) => r.location_id === candidate.location_id && r.status === candidate.status);
    }
    if (table === 'location_profile_change_requests' && ['pending', 'changes_requested'].includes(candidate.status)) {
      return others.some((r) => r.location_id === candidate.location_id && ['pending', 'changes_requested'].includes(r.status));
    }
    if (table === 'location_special_dates' && !candidate.end_date) {
      return others.some((r) => !r.end_date && r.location_id === candidate.location_id && r.date === candidate.date);
    }
    return false;
  };

  class Query {
    constructor(table) { this.table = table; this.filters = []; this.op = 'select'; this.one = null; this.head = false; this.orders = []; }
    select(_columns, opts) { if (this.op === 'select') { this.head = !!opts?.head; this.withCount = opts?.count === 'exact'; } this.returning = true; return this; }
    insert(payload) { this.op = 'insert'; this.payload = payload; return this; }
    update(payload) { this.op = 'update'; this.payload = payload; return this; }
    delete() { this.op = 'delete'; return this; }
    eq(c, v) { this.filters.push((r) => r[c] === v); return this; }
    neq(c, v) { this.filters.push((r) => r[c] !== v); return this; }
    in(c, v) { this.filters.push((r) => v.includes(r[c])); return this; }
    is(c, v) { this.filters.push((r) => (r[c] ?? null) === v); return this; }
    not(c, _op, v) { this.filters.push((r) => (r[c] ?? null) !== v); return this; }
    or() { return this; }
    gte(c, v) { this.filters.push((r) => r[c] >= v); return this; }
    lte(c, v) { this.filters.push((r) => r[c] <= v); return this; }
    gt(c, v) { this.filters.push((r) => r[c] > v); return this; }
    order(c, o) { this.orders.push([c, o?.ascending !== false]); return this; }
    range() { return this; }
    limit() { return this; }
    single() { this.one = 'single'; return this; }
    maybeSingle() { this.one = 'maybe'; return this; }
    then(resolve, reject) { return Promise.resolve().then(() => this.run()).then(resolve, reject); }

    matches() { return rows(this.table).filter((r) => this.filters.every((f) => f(r))); }

    run() {
      const now = () => new Date(Date.now() + (tick += 1)).toISOString();
      if (this.op === 'insert') {
        const list = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((p) => ({ id: randomUUID(), created_at: now(), updated_at: now(), status: this.table === 'lg_menu_revisions' ? 'DRAFT' : undefined, ...p }));
        for (const row of list) {
          if (violates(this.table, row)) return { data: null, error: { code: '23505', message: 'duplicate' } };
          rows(this.table).push(row);
        }
        return this.finish(list);
      }
      if (this.op === 'update') {
        const found = this.matches();
        for (const row of found) {
          const next = { ...row, ...this.payload };
          if (violates(this.table, next, row)) return { data: null, error: { code: '23505', message: 'duplicate' } };
          Object.assign(row, this.payload);
          if (this.table === 'lg_menu_revisions') row.updated_at = now();
        }
        return this.finish(found);
      }
      if (this.op === 'delete') {
        const found = this.matches();
        tables[this.table] = rows(this.table).filter((r) => !found.includes(r));
        return { data: null, error: null };
      }
      let found = this.matches();
      for (const [c, asc] of [...this.orders].reverse()) {
        found = [...found].sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (asc ? 1 : -1));
      }
      if (this.head) return { data: null, count: found.length, error: null };
      const result = this.finish(found);
      return this.withCount ? { ...result, count: found.length } : result;
    }

    finish(list) {
      const data = list.map((r) => embed(this.table, r));
      if (this.one === 'single') return data.length === 1 ? { data: data[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'no rows' } };
      if (this.one === 'maybe') return { data: data[0] ?? null, error: null };
      return { data, error: null };
    }
  }

  let tick = 0;

  const isLive = (locationId) => {
    const l = rows('locations').find((r) => r.id === locationId);
    if (!l?.active || l.availability_state === 'not_redeemable') return false;
    if (!l.partner_id) return true;
    const p = rows('partners').find((r) => r.id === l.partner_id);
    return p?.onboarding_status === 'live' && p.active === true;
  };

  const rpc = async (name, args) => {
    if (name !== 'lg_menu_review_decide') return { data: null, error: { message: `unknown rpc ${name}` } };
    const failWith = (message) => ({ data: null, error: { message } });
    const { p_revision_id: id, p_admin_id: adminId, p_decision: decision, p_feedback: feedback, p_expected_hash: hash } = args;
    if (!['APPROVED', 'CHANGES_REQUIRED'].includes(decision)) return failWith('invalid_decision');
    if (decision === 'CHANGES_REQUIRED' && !feedback?.trim()) return failWith('feedback_required');
    const r = rows('lg_menu_revisions').find((x) => x.id === id);
    if (!r) return failWith('revision_not_found');
    if (r.status !== 'IN_REVIEW') return failWith('revision_not_in_review');
    if (!hash || hash !== r.content_hash) return failWith('revision_hash_mismatch');
    const live = isLive(r.location_id);
    Object.assign(r, { status: decision, decision, feedback: feedback ?? null, reviewed_by: adminId, reviewed_at: new Date().toISOString(), approved_at: decision === 'APPROVED' ? new Date().toISOString() : null });
    if (decision === 'APPROVED' && live) {
      r.status = 'PUBLISHED';
      r.published_at = new Date().toISOString();
      rows('locations').find((l) => l.id === r.location_id).last_published_menu_revision_id = r.id;
    }
    return { data: { revision_id: r.id, status: r.status, business_live: live }, error: null };
  };

  const client = {
    from: (table) => new Query(table),
    rpc,
    auth: {
      getUser: async (token) => {
        const profileId = String(token).replace(/^user-/, '');
        return rows('users').includes(profileId) ? { data: { user: { id: profileId, email: `${profileId}@test.invalid` } }, error: null } : { data: { user: null }, error: { message: 'bad token' } };
      },
    },
    storage: {
      from: (bucket) => ({
        upload: async (path) => { storageCalls.push({ op: 'upload', bucket, path }); return { error: null }; },
        remove: async (paths) => { storageCalls.push({ op: 'remove', bucket, paths }); return { error: null }; },
        getPublicUrl: (path) => ({ data: { publicUrl: `https://stub.invalid/storage/v1/object/public/${bucket}/${path}` } }),
        createSignedUrls: async (paths) => { storageCalls.push({ op: 'sign', bucket, paths }); return { data: paths.map((path) => ({ path, signedUrl: `https://stub.invalid/sign/${bucket}/${path}?token=x` })), error: null }; },
      }),
    },
  };

  return { client, tables, rows, storageCalls, seed: (name, list) => { tables[name] = [...rows(name), ...list]; } };
}
