/**
 * Mirrors BACKEND/constants/teamPermissions.js's PERMISSION_TEMPLATES
 * verbatim (labels/descriptions) — `partner_members` is a table shared
 * with LC Business OS, so an existing member invited from THAT app may
 * carry any of these templates; all are kept here so the Team list can
 * label them correctly.
 *
 * `LG_RELEVANT_TEMPLATES` is a TASK 15 scoping decision, not a backend
 * concept: since this is the Localgifts-only business app, the INVITE
 * form only offers the two LG-relevant templates (`lg_gift_manager`,
 * `lg_redeem_staff`) — offering `claim_staff`/`order_staff`/`menu_manager`/
 * `finance`/`delivery_staff` here would be confusing (none of those are
 * features this app has). An existing member with one of those (invited
 * from `admin/` instead) still displays correctly via the full label map.
 */
export const PERMISSION_TEMPLATES = {
  claim_staff: { label: 'Claim Staff', description: 'Process physical Claims only' },
  order_staff: { label: 'Order Staff', description: 'Accept and progress orders' },
  menu_manager: { label: 'Menu Manager', description: 'Edit Offers and availability' },
  finance: { label: 'Finance', description: 'View payouts and statements' },
  delivery_staff: { label: 'Delivery Staff', description: 'View assigned Delivery orders' },
  lg_gift_manager: { label: 'Localgifts Manager', description: 'Create, edit and publish Localgifts' },
  lg_redeem_staff: { label: 'Localgifts Redemption', description: 'Scan and redeem Localgifts' },
};

export const LG_RELEVANT_TEMPLATES = ['lg_gift_manager', 'lg_redeem_staff'];

export const BASE_ROLES = ['manager', 'staff'];

export const BASE_ROLE_LABEL = { owner: 'Owner', manager: 'Manager', staff: 'Staff' };
