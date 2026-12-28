import {
  Send,
  CircleDot,
  BadgeCheck,
  LayoutDashboard,
  ListChecks,
  Sparkles,
  HandHeart,
  ClipboardCheck,
  PackageCheck,
  UserCog,
  UtensilsCrossed,
  Gift,
  CalendarHeart,
  CreditCard,
  Banknote,
  MapPin,
  Map,
  Handshake,
  Tag,
  UserPlus,
  Mailbox,
  BookOpenText,
  WalletCards,
  ScrollText,
  LayoutGrid,
  Globe,
  Mail,
  GalleryHorizontal,
  MapPinned,
  BadgePercent,
  Baby,
} from "lucide-react";

/**
 * Review-doc item 4 ("LG-Only Admin") — direct user request: "a simple,
 * clean and dedicated LocalGifts Admin that feels clearly separate from
 * Locals Choice... compact, easy to understand and LG-focused."
 *
 * Every item here routes into the SAME real pages/components the mixed
 * /admin app already uses (no second implementation) — just mounted under
 * /lg-admin/* with LG-irrelevant items removed entirely, and the two
 * genuinely cross-product pages (Payouts, Locations) locked to LocalGifts
 * data only (see their own `lockProduct="lg"` prop). Direct user
 * correction (x2): this portal shows only LG data end to end, and is one
 * single portal, not sub-groups pretending to be separate areas within
 * it — one flat list, no group labels at all (not even a "LocalGifts"
 * heading), Dashboard included.
 *
 * Direct user report — every reused page/component that builds its own
 * cross-page links (row clicks, back buttons, breadcrumbs, tab nav) used
 * to hardcode the classic `/admin/...` prefix regardless of which portal
 * it was actually rendered under, bouncing an /lg-admin visitor straight
 * out into the LC-chrome shell the moment they clicked anything one level
 * deep (Business reviews rows, "Edit in full editor", Give's own tabs,
 * etc.). Fixed at the root with a shared `getAdminBasePath(pathname)`
 * helper (`@/lib/adminPortal`) threaded through every such link, and by
 * mounting Give's own whole route tree under /lg-admin/give too (it was
 * already 100% LocalGifts-only data — now it also stays in this portal's
 * own chrome, not just the data).
 */
export const lgAdminNavGroups = [
  {
    label: null,
    items: [
      { label: "Dashboard", href: "/lg-admin", icon: LayoutDashboard, exact: true },
      { label: "Action Center", href: "/lg-admin/actions", icon: ListChecks, badge: "actions" },
    ],
  },
  // Client review 2023-10-26 (Admin cleanup): "keep all functions logically
  // grouped, without unnecessary menus". Same pages as before, just grouped
  // by the job an admin is doing, in the order Admin 1.0 lists them
  // (review -> businesses -> gifts & orders -> give -> finance -> management).
  {
    label: "Reviews",
    items: [
      { label: "Business reviews", href: "/lg-admin/onboarding", icon: ClipboardCheck, excludePrefix: "/lg-admin/onboarding/assisted" },
      { label: "Gift reviews", href: "/lg-admin/gifts?tab=gift-reviews", icon: PackageCheck },
      { label: "Profile changes", href: "/lg-admin/profile-changes", icon: UserCog },
      // #3 (24 Nov 2026): business logos waiting for approval before they show on the Store Page (migration 239).
      { label: "Logo reviews", href: "/lg-admin/logos", icon: BadgeCheck },
      // Client answer 4 (30 Nov 2026): Store Page links to Google listings, uncertain ones checked here (migration 253).
      { label: "Google listings", href: "/lg-admin/google-links", icon: MapPinned },
      { label: "Gift changes", href: "/lg-admin/gift-changes", icon: Gift },
      { label: "Menu reviews", href: "/lg-admin/menu-reviews", icon: UtensilsCrossed },
      { label: "Assisted onboarding", href: "/lg-admin/onboarding/assisted", icon: UserPlus },
    ],
  },
  {
    label: "Businesses",
    items: [
      { label: "Businesses", href: "/lg-admin/locations", icon: MapPin },
      { label: "Partners", href: "/lg-admin/partners", icon: Handshake },
      // Selected Partners (15 Dec 2026): reminders, follow-up and the offer report.
      { label: "Selected Partners", href: "/lg-admin/selected-partners", icon: BadgePercent },
      // Selected · Haarlem 30 (28 Dec 2026): personal invitation links for prospect businesses and their replies.
      { label: "Haarlem 30 invitations", href: "/lg-admin/selected", icon: Send },
      { label: "Regions & places", href: "/lg-admin/regions", icon: Map },
      // LocalGifts for Kids (phase 0): on/off, regions and the Kids Gift review.
      { label: "LG for Kids", href: "/lg-admin/kids", icon: Baby },
    ],
  },
  {
    label: "Gifts & Orders",
    items: [
      { label: "Gifts & Sales", href: "/lg-admin/gifts", icon: Sparkles },
      { label: "Gift Cards", href: "/lg-admin/card-templates", icon: WalletCards },
      { label: "LG Card", href: "/lg-admin/lg-cards", icon: CreditCard },
      { label: "Gift Calendar", href: "/lg-admin/calendar-holidays", icon: CalendarHeart },
    ],
  },
  {
    label: "Give",
    items: [
      { label: "Give", href: "/lg-admin/give", icon: HandHeart },
      // Give Home V15: the hero's occasion tiles + their public occasion pages (migration 229).
      { label: "Occasion pages", href: "/lg-admin/occasion-pages", icon: CalendarHeart },
      // #37: the two Gift rows on the customer Home (seasonal by date + evergreen), Gifts picked and ordered here (migration 238).
      { label: "Home carousels", href: "/lg-admin/home-carousels", icon: GalleryHorizontal },
      // Discover theme circles per region: photo posts of LIVE Gifts in Admin order (migration 251).
      { label: "Stories & collections", href: "/lg-admin/discover-themes", icon: CircleDot },
    ],
  },
  {
    label: "Finance",
    items: [{ label: "Payouts", href: "/lg-admin/payouts", icon: Banknote }],
  },
  {
    label: "Management",
    items: [
      // The customer-facing categories (name, picture, short description on Home); Taxonomy below is Give's own categories/preferences/occasions.
      { label: "Categories", href: "/lg-admin/categories", icon: LayoutGrid },
      { label: "Gift options", href: "/lg-admin/gift-options", icon: Tag },
      { label: "Stories", href: "/lg-admin/stories", icon: BookOpenText },
      { label: "Early access", href: "/lg-admin/early-access", icon: Mailbox },
      { label: "Contact", href: "/lg-admin/contact", icon: Mail },
      { label: "Website phase", href: "/lg-admin/website-phase", icon: Globe },
      { label: "Audit log", href: "/lg-admin/audit-log", icon: ScrollText },
    ],
  },
];
