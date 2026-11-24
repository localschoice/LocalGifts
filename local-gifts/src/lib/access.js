/**
 * Mirrors BACKEND/constants/teamPermissions.js's `canAccessPage()` exactly
 * — added after a direct user report that some More sub-pages (Payments &
 * payouts, Business profile) showed real content/empty-but-misleading
 * states to a role that shouldn't have access at all, instead of a clear
 * "you don't have access" message the way Gifts/Sales already do.
 *
 * Only the pieces of the real matrix this app's pages actually need are
 * mirrored (`finance` for Payouts, `profile` for Business profile) — not
 * the full LC-wide page set (menu/benefits/claims/orders/etc., which have
 * no equivalent screen in this LG-only app). Keep this in sync with the
 * backend file if that file's MANAGER_PAGES/STAFF_TEMPLATE_PAGES ever
 * change for these two keys.
 */
const MANAGER_PAGES = ['profile', 'team', 'lg_gifts', 'lg_redeem'];

const STAFF_TEMPLATE_PAGES = {
  finance: ['finance'],
  lg_gift_manager: ['lg_gifts'],
  lg_redeem_staff: ['lg_redeem'],
};

/**
 * @param {{ role?: string, permissions?: 'all'|string[] } | null | undefined} session - useSession()'s data
 * @param {string} pageKey
 * @returns {boolean}
 */
export function canAccessPage(session, pageKey) {
  if (!session) return false;
  if (session.role === 'owner') return true;
  if (session.role === 'manager') return MANAGER_PAGES.includes(pageKey);
  if (session.role === 'staff') {
    const templates = Array.isArray(session.permissions) ? session.permissions : [];
    return templates.some((t) => STAFF_TEMPLATE_PAGES[t]?.includes(pageKey));
  }
  return false;
}
