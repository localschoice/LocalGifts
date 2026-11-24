import { apiFetch, tokenStore, customerTokenStore } from "@/lib/api";

// Business OS: /api/customer/me now returns a `roles` array (a profile can be
// both a customer and a partner) — a `partner` role routes into /business
// instead of the plain customer session.
function roleFromCustomer(user) {
  return user.roles?.includes("partner") ? "partner" : "customer";
}

export const authService = {
  async login({ email, password }) {
    // Try customer first; if that fails try admin.
    try {
      const { access_token } = await apiFetch("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      // Store token in localStorage so Safari (which blocks cross-site cookies) can
      // send it via Authorization header on subsequent requests — mirrors the admin
      // fallback below. Without this, the /api/customer/me call right after login
      // has no cookie to rely on in Safari and looks like a 401, which then
      // incorrectly falls through to the admin login attempt.
      if (access_token) customerTokenStore.set(access_token);
      const user = await apiFetch("/api/customer/me");
      return { ...user, role: roleFromCustomer(user) };
    } catch (customerErr) {
      customerTokenStore.clear();
      if (customerErr.status !== 401 && customerErr.status !== 400) throw customerErr;
    }

    const { token } = await apiFetch("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    // Store token in localStorage so Safari (which blocks cross-site cookies) can
    // send it via Authorization header on subsequent requests.
    tokenStore.set(token);
    const admin = await apiFetch("/api/admin/me");
    return { ...admin, role: "admin" };
  },

  async logout(role) {
    if (role === "admin") tokenStore.clear();
    else customerTokenStore.clear();
    const path = role === "admin" ? "/api/admin/logout" : "/api/auth/logout";
    return apiFetch(path, { method: "POST" });
  },

  async resolveSession() {
    // Called on mount to rehydrate auth state from the existing cookie or stored token.
    try {
      const admin = await apiFetch("/api/admin/me");
      return { ...admin, role: "admin" };
    } catch {
      // Token invalid or missing — clear it to avoid sending stale tokens.
      tokenStore.clear();
    }
    try {
      const user = await apiFetch("/api/customer/me");
      return { ...user, role: roleFromCustomer(user) };
    } catch {
      customerTokenStore.clear();
      return null;
    }
  },
};
