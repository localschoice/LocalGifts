// Frontend mirror of BACKEND/constants/teamPermissions.js's canAccessPage /
// isDeliveryOnlyOrders — kept as a small static copy (same pattern as
// teamPermissions.js) so the sidebar and the /business layout guard can
// filter/redirect without a network round trip once the session is loaded.
// The backend is the actual enforcement boundary (routes/business.js); this
// is UI-only and must stay in sync with it by hand.

// Manager's fixed bundle — same set as MANAGER_PERMISSIONS_LABEL, plus
// Localgifts (Manager gets the full operational bundle; Staff only gets it
// via the opt-in lg_gift_manager template below).
export const MANAGER_PAGES = ["profile", "menu", "benefits", "claims", "orders", "team", "lg_gifts", "lg_redeem"];

// Which page(s) each Staff template unlocks. delivery_staff also unlocks
// 'orders', scoped server-side to delivery-channel orders only.
export const STAFF_TEMPLATE_PAGES = {
  claim_staff: ["claims"],
  order_staff: ["orders"],
  menu_manager: ["menu"],
  finance: ["finance"],
  delivery_staff: ["orders"],
  lg_gift_manager: ["lg_gifts"],
  lg_redeem_staff: ["lg_redeem"],
};

// Never granted to Manager or Staff, regardless of templates.
const OWNER_ONLY_PAGES = ["overview", "availability", "settings"];

/**
 * @param {{ role: 'owner'|'manager'|'staff', permissions: 'all'|string[] } | undefined} session
 * @param {string} pageKey
 */
export function canAccessPage(session, pageKey) {
  if (!session) return false;
  if (session.role === "owner") return true;
  if (OWNER_ONLY_PAGES.includes(pageKey)) return false;
  if (session.role === "manager") return MANAGER_PAGES.includes(pageKey);
  if (session.role === "staff") {
    const templates = Array.isArray(session.permissions) ? session.permissions : [];
    return templates.some((t) => STAFF_TEMPLATE_PAGES[t]?.includes(pageKey));
  }
  return false;
}
