import PageHeader from "@/components/admin/PageHeader";
import GiveSubNav from "@/components/admin/GiveSubNav";

/**
 * Give Admin (track 02) — TASK 1. Wraps only the three index-level views
 * (Overview/Taxonomy/Match Preview — see GiveSubNav.jsx's own header
 * comment for why a `(tabs)` route group, not a plain `/admin/give/layout.jsx`
 * that would also catch the two detail routes).
 *
 * Structure mirrors `/admin/lg/page.jsx`'s own precedent exactly: one fixed
 * `PageHeader` for the whole section, a sub-nav row below it (that page
 * uses client-state `Tabs`; this one uses real routes via `GiveSubNav`,
 * see that component's own header comment for why), then `{children}` —
 * each of the three page.jsx files owns only its own content, not a
 * second PageHeader.
 */
export default function GiveTabsLayout({ children }) {
  return (
    <>
      <PageHeader title="Give Admin" description="Business, Gift and Taxonomy data behind the customer Give flow." />
      <div className="space-y-4 p-6">
        <GiveSubNav />
        {children}
      </div>
    </>
  );
}
