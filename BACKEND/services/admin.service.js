import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import supabaseAdmin from "../config/supabaseAdmin.js";

export async function findAdminByEmail(email) {
  const { data, error } = await supabaseAdmin
    .from("admin_users")
    // Review-doc item 4 ("LG-Only Admin") — `scope` added (migration 169)
    // so signAdminToken below can bake the REAL per-account scope into the
    // JWT instead of a hardcoded literal.
    // `*` (not a column list) so a database that has not got migration 186 (`disabled_at`) yet keeps working: the flag is then simply absent.
    .select("*")
    .eq("email", email)
    .maybeSingle();

  if (error) throw error;
  return data;
}

// Is this admin account still allowed in? Missing row (deleted) or `disabled_at` set (migration 186) = no. Checked on every admin
// request by requireAdmin, so deactivating an account also kills the tokens it already holds. A short in-memory cache keeps this to
// about one lookup per admin per 15 s; deactivation therefore takes effect within 15 s.
const ACTIVE_TTL_MS = 15_000;
const activeCache = new Map(); // id -> { ok, at }

export function clearAdminActiveCache() {
  activeCache.clear();
}

// Same lookup as isAdminActive, plus the account's CURRENT scope from the database (not the one baked into the JWT at login), so a
// scope change takes effect within the same 15 s window as a deactivation.
export async function getAdminAccess(adminId) {
  if (!adminId) return { ok: false, scope: null };
  const hit = activeCache.get(adminId);
  if (hit && Date.now() - hit.at < ACTIVE_TTL_MS) return { ok: hit.ok, scope: hit.scope };
  const { data, error } = await supabaseAdmin.from("admin_users").select("*").eq("id", adminId).maybeSingle();
  if (error) throw error;
  const ok = !!data && !data.disabled_at;
  const scope = data?.scope ?? "all";
  activeCache.set(adminId, { ok, scope, at: Date.now() });
  return { ok, scope };
}

export async function isAdminActive(adminId) {
  return (await getAdminAccess(adminId)).ok;
}

export async function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

export function signAdminToken(admin) {
  if (!process.env.JWT_SECRET) throw new Error("Missing JWT_SECRET");

  return jwt.sign(
    // `role: "admin"` stays a fixed literal — requireAdmin's own gate is
    // unchanged, every existing admin account (scope='all' by migration
    // 169's own default) keeps working exactly as before. `scope` is the
    // new, real, DB-backed claim the LG-only portal's login redirect and
    // layout guard branch on.
    { sub: admin.id, email: admin.email, role: "admin", scope: admin.scope ?? "all" },
    process.env.JWT_SECRET,
    { expiresIn: "8h" }
  );
}
