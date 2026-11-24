"use client";

// Partners is a genuinely cross-product table (LC and LG businesses share
// one `partners` row) — locked to LocalGifts-only rows here via
// `lockProduct="lg"` (see PartnersPage's own `submitted_at`-based product
// filter), with the now-redundant product toggle/column hidden entirely.
import PartnersPage from "@/app/admin/partners/page.jsx";

export default function LgAdminPartnersPage() {
  return <PartnersPage lockProduct="lg" />;
}
