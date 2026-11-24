import {
  LayoutDashboard,
  Ticket,
  Users,
  Handshake,
  MapPin,
  Map,
  MapPinned,
  MessageSquare,
  Mail,
  FileText,
  Home,
  Tag,
  ScanLine,
  Gift,
  ClipboardList,
  Lightbulb,
  UserX,
  Banknote,
  Award,
  BookOpenText,
  Globe,
  UtensilsCrossed,
} from "lucide-react";

// Direct user request (2026-10-05) — now that LocalGifts has its own
// dedicated portal (`/lg-admin`, lgAdminNav.js), this sidebar goes back to
// showing Locals Choice only: every LG-specific entry (Localgifts, Give,
// Business reviews, Gift reviews, Profile changes, Gift changes, Gift
// Calendar, LG Card) removed, and the product grouping (Localgifts /
// Shared / Locals Choice sections) removed too — one flat list, same shape
// `lgAdminNav.js` already settled on for its own portal.
//
// Payouts/Locations/Partners/Categories stay — they're genuinely shared
// tables (see each page's own `lockProduct` prop) and Locals Choice still
// needs them; only the LG-only destinations were removed, not the shared
// ones LC itself still relies on.
export const adminNavGroups = [
  {
    label: null,
    items: [
      {
        label: "Dashboard",
        href: "/admin",
        icon: LayoutDashboard,
        exact: true,
      },
      {
        label: "Payouts",
        href: "/admin/payouts",
        icon: Banknote,
      },
      {
        label: "Locations",
        href: "/admin/locations",
        icon: MapPin,
      },
      {
        label: "Partners",
        href: "/admin/partners",
        icon: Handshake,
      },
      {
        label: "Stories",
        href: "/admin/stories",
        icon: BookOpenText,
      },
      {
        label: "Categories",
        href: "/admin/categories",
        icon: Tag,
      },
      {
        label: "Passes",
        href: "/admin/passes",
        icon: Ticket,
      },
      {
        label: "Scan Logs",
        href: "/admin/scan-logs",
        icon: ScanLine,
      },
      {
        label: "Benefit Usage",
        href: "/admin/deal-usages",
        icon: Gift,
      },
      {
        label: "Claims",
        href: "/admin/claims",
        icon: ClipboardList,
      },
      {
        label: "Customers",
        href: "/admin/customers",
        icon: Users,
      },
      {
        label: "Member Relationships",
        href: "/admin/member-relationships",
        icon: Award,
      },
      {
        label: "Deletion Requests",
        href: "/admin/deletion-requests",
        icon: UserX,
      },
      {
        label: "Areas & Cities",
        href: "/admin/areas",
        icon: Map,
      },
      {
        label: "Delivery Areas",
        href: "/admin/delivery-areas",
        icon: MapPinned,
      },
      {
        label: "Inquiries",
        href: "/admin/inquiries",
        icon: MessageSquare,
      },
      {
        label: "Place Tips",
        href: "/admin/place-tips",
        icon: MapPin,
      },
      {
        label: "Initiative Tips",
        href: "/admin/initiative-tips",
        icon: Lightbulb,
      },
      {
        label: "Contact",
        href: "/admin/contact",
        icon: Mail,
      },
      {
        label: "Homepage",
        href: "/admin/homepage",
        icon: Home,
      },
      {
        label: "CMS",
        href: "/admin/cms",
        icon: FileText,
      },
      {
        label: "Website phase",
        href: "/admin/website-phase",
        icon: Globe,
      },
      {
        label: "Menu reviews",
        href: "/admin/menu-reviews",
        icon: UtensilsCrossed,
      },
    ],
  },
];

// Flat form, unchanged shape from before this grouping — kept in case
// anything outside AdminSidebar.jsx ever needs the plain list again.
export const adminNavItems = adminNavGroups.flatMap((group) => group.items);
