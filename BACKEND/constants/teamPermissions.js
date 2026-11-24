/**
 * constants/teamPermissions.js
 *
 * Team & Access permission catalog. Staff members are granted one or more
 * of these templates at invite time; Manager gets a fixed, non-editable
 * bundle (MANAGER_PERMISSIONS_LABEL below); Owner implicitly has all of it
 * and is never stored as a partner_members row (see business.team.service.js).
 *
 * These are labels/storage keys only — no route enforces them yet. Gating
 * business.* routes by these scopes is a follow-up pass.
 */

export const PERMISSION_TEMPLATES = {
  claim_staff: {
    label: 'Claim Staff',
    description: 'Process physical Claims only',
  },
  order_staff: {
    label: 'Order Staff',
    description: 'Accept and progress orders',
  },
  menu_manager: {
    label: 'Menu Manager',
    description: 'Edit Offers and availability',
  },
  finance: {
    label: 'Finance',
    description: 'View payouts and statements',
  },
  delivery_staff: {
    label: 'Delivery Staff',
    description: 'View assigned Delivery orders',
  },
  lg_gift_manager: {
    label: 'Localgifts Manager',
    description: 'Create, edit and publish Localgifts',
  },
  lg_redeem_staff: {
    label: 'Localgifts Redemption',
    description: 'Scan and redeem Localgifts from Business OS',
  },
};

export const PERMISSION_TEMPLATE_KEYS = Object.keys(PERMISSION_TEMPLATES);

// Manager's bundle is fixed and not editable — display copy only.
export const MANAGER_PERMISSIONS_LABEL = 'Profile, Menu, Benefits, Claims, Orders, Team, Localgifts';

export const BASE_ROLES = ['manager', 'staff'];

// ─── Page access matrix ─────────────────────────────────────────────────────
// Drives requirePartnerPermission (backend route gate) and the frontend nav
// filter/redirect (admin/src/lib/businessAccess.js mirrors this 1:1). Page
// keys match businessNav.js's `page` field and BusinessSidebar's rendering
// order — Overview, Availability, Settings are Owner-only; Manager gets a
// fixed set; Staff gets whatever its permission_templates map to below.

// Manager's fixed bundle — same set as MANAGER_PERMISSIONS_LABEL above, plus
// Localgifts (Manager gets the full operational bundle short of Owner-only
// pages; Staff only gets it via the opt-in lg_gift_manager template below).
// Note: LG redemption stays reachable with no login at all via the location's
// public scan_token page (routes/lg.scan.js), same unauthenticated pattern as
// the existing deals scan/use-benefit flow — that page keeps working as-is.
// 'lg_gifts' gates the Business OS page for creating/managing/publishing
// gifts; 'lg_redeem' gates the separate, authenticated Business OS
// Scan & Redeem page (routes/business.js /lg/scan/*) for merchants who'd
// rather redeem from inside their own dashboard.
export const MANAGER_PAGES = ['profile', 'menu', 'benefits', 'claims', 'orders', 'team', 'lg_gifts', 'lg_redeem'];

// Which page(s) each Staff template unlocks. delivery_staff also unlocks
// 'orders' but scoped to delivery-channel orders only — see isDeliveryOnlyOrders.
export const STAFF_TEMPLATE_PAGES = {
  claim_staff: ['claims'],
  order_staff: ['orders'],
  menu_manager: ['menu'],
  finance: ['finance'],
  delivery_staff: ['orders'],
  lg_gift_manager: ['lg_gifts'],
  lg_redeem_staff: ['lg_redeem'],
};

// Never granted to Manager or Staff, regardless of templates.
const OWNER_ONLY_PAGES = ['overview', 'availability', 'settings'];

/**
 * @param {{ role: 'owner'|'manager'|'staff', permissions: 'all'|string[] }} partner - req.partner
 * @param {string} pageKey
 * @returns {boolean}
 */
export function canAccessPage(partner, pageKey) {
  if (partner?.role === 'owner') return true;
  if (OWNER_ONLY_PAGES.includes(pageKey)) return false;
  if (partner?.role === 'manager') return MANAGER_PAGES.includes(pageKey);
  if (partner?.role === 'staff') {
    const templates = Array.isArray(partner.permissions) ? partner.permissions : [];
    return templates.some((t) => STAFF_TEMPLATE_PAGES[t]?.includes(pageKey));
  }
  return false;
}

/**
 * True when this partner's Orders access must be scoped to delivery-channel
 * orders only — Staff with `delivery_staff` but not the broader `order_staff`.
 * @param {{ role: string, permissions: 'all'|string[] }} partner - req.partner
 */
export function isDeliveryOnlyOrders(partner) {
  if (partner?.role !== 'staff') return false;
  const templates = Array.isArray(partner.permissions) ? partner.permissions : [];
  return templates.includes('delivery_staff') && !templates.includes('order_staff');
}
