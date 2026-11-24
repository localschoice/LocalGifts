"use client";

// The LocalGifts website's Contact form writes to the same contact inbox as /admin/contact, so the LG portal shows that same page.
import ContactPage from "@/app/admin/contact/page.jsx";

export default function LgAdminContactPage() {
  return <ContactPage />;
}
