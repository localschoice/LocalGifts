import {
  LayoutDashboard,
  ShoppingBag,
  CheckSquare,
  CircleUserRound,
  ClipboardList,
  Gem,
  Clock,
  Euro,
  Users,
  Settings,
  Sparkles,
  ScanLine,
} from "lucide-react";

// `page` matches the permission keys in lib/businessAccess.js /
// BACKEND/constants/teamPermissions.js — used to filter this list by role
// (BusinessSidebar) and to pick a redirect target (business/layout.jsx).
//
// Note: pageKeyForPathname (business/layout.jsx) matches the *first* item
// whose href prefixes the current path — "Scan & Redeem" (/business/lg/redeem)
// must stay listed before "Localgifts" (/business/lg) so it isn't shadowed
// by the shorter prefix.
export const businessNavItems = [
  { label: "Overview", href: "/business", icon: LayoutDashboard, exact: true, page: "overview" },
  { label: "Orders", href: "/business/orders", icon: ShoppingBag, page: "orders" },
  { label: "Claims", href: "/business/claims", icon: CheckSquare, page: "claims" },
  { label: "Profile", href: "/business/profile", icon: CircleUserRound, page: "profile" },
  { label: "Menu & Services", href: "/business/menu-services", icon: ClipboardList, page: "menu" },
  { label: "Benefits", href: "/business/benefits", icon: Gem, page: "benefits" },
  { label: "Scan & Redeem", href: "/business/lg/redeem", icon: ScanLine, page: "lg_redeem" },
  { label: "Localgifts", href: "/business/lg", icon: Sparkles, page: "lg_gifts" },
  { label: "Availability & Fulfilment", href: "/business/availability", icon: Clock, page: "availability" },
  { label: "Finance & Payouts", href: "/business/finance", icon: Euro, page: "finance" },
  { label: "Team & Access", href: "/business/team", icon: Users, page: "team" },
  { label: "Settings", href: "/business/settings", icon: Settings, page: "settings" },
];
