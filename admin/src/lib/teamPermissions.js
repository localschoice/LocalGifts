// Frontend mirror of BACKEND/constants/teamPermissions.js — kept as a small
// static copy (rather than a round trip) since these labels only drive the
// invite form and the static templates panel; no route enforces them yet.

export const PERMISSION_TEMPLATES = {
  claim_staff: {
    label: "Claim Staff",
    description: "Process physical Claims only",
  },
  order_staff: {
    label: "Order Staff",
    description: "Accept and progress orders",
  },
  menu_manager: {
    label: "Menu Manager",
    description: "Edit Offers and availability",
  },
  finance: {
    label: "Finance",
    description: "View payouts and statements",
  },
  delivery_staff: {
    label: "Delivery Staff",
    description: "View assigned Delivery orders",
  },
  lg_gift_manager: {
    label: "Localgifts Manager",
    description: "Create, edit and publish Localgifts",
  },
  lg_redeem_staff: {
    label: "Localgifts Redemption",
    description: "Scan and redeem Localgifts from Business OS",
  },
};

export const PERMISSION_TEMPLATE_KEYS = Object.keys(PERMISSION_TEMPLATES);

export const MANAGER_PERMISSIONS_LABEL = "Profile, Menu, Benefits, Claims, Orders, Team, Localgifts";

export const BASE_ROLE_OPTIONS = [
  { value: "manager", label: "Manager" },
  { value: "staff", label: "Staff" },
];
