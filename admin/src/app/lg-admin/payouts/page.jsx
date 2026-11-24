"use client";

// Payouts' own toggle is locked to LocalGifts here — same real list/detail
// dialog as /admin/payouts, just forced to the 'lg' side with the toggle UI
// hidden (see AdminPayoutsPage's `lockProduct` prop).
import AdminPayoutsPage from "@/app/admin/payouts/page.jsx";

export default function LgAdminPayoutsPage() {
  return <AdminPayoutsPage lockProduct="lg" />;
}
