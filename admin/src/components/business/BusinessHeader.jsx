"use client";

import { useState } from "react";
import { Menu } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import BusinessSidebar from "./BusinessSidebar";

export default function BusinessHeader() {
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
        Locals<span className="text-gold" data-no-translate>Choice</span>
        <span className="ml-1.5 text-xs font-normal text-muted-fg">Business OS</span>
      </span>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-56! p-0" showCloseButton={false}>
          <SheetTitle className="sr-only">Business navigation</SheetTitle>
          <BusinessSidebar onNavigate={() => setOpen(false)} onClose={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
    </header>
  );
}
