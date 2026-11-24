"use client";

import { useState } from "react";
import { Menu } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import AdminSidebar from "./AdminSidebar";

// Review-doc item 4 ("LG-Only Admin") — same generalization as
// AdminSidebar.jsx, reused by the new /lg-admin portal's mobile header.
export default function AdminHeader({ groups, homeHref, brand }) {
  const [open, setOpen] = useState(false);

  return (
    <header className="flex h-14 items-center border-b border-border bg-surface px-4 lg:hidden">
      <button
        onClick={() => setOpen(true)}
        className="rounded-md p-1.5 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors"
        aria-label="Open menu"
      >
        <Menu size={20} />
      </button>

      <span className="ml-3 text-base font-semibold tracking-tight">
        {brand ?? (
          <>
            Locals<span className="text-gold" data-no-translate>Choice</span>
            <span className="ml-1.5 text-xs font-normal text-muted-fg">Admin</span>
          </>
        )}
      </span>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-56! p-0" showCloseButton={false}>
          <SheetTitle className="sr-only">Admin navigation</SheetTitle>
          <AdminSidebar onNavigate={() => setOpen(false)} onClose={() => setOpen(false)} groups={groups} homeHref={homeHref} brand={brand} />
        </SheetContent>
      </Sheet>
    </header>
  );
}
