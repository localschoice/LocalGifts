"use client";

import { useState } from "react";
import { useContact } from "@/hooks/useContact";
import PageHeader from "@/components/admin/PageHeader";
import ContactDetailSheet from "@/components/admin/ContactDetailSheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDate } from "@/utils";

export default function ContactPage() {
  const [filter, setFilter]     = useState("unread");
  const [selected, setSelected] = useState(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const params = {
    ...(filter === "unread" && { read: false }),
    ...(filter === "read"   && { read: true }),
  };

  const { data: messages, isLoading } = useContact(params);
  const list = Array.isArray(messages) ? messages : [];

  const openDetail = (msg) => {
    setSelected(msg);
    setSheetOpen(true);
  };

  return (
    <>
      <PageHeader
        title="Contact Messages"
        description="General contact form submissions from visitors."
        actions={
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-32 cursor-pointer">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="unread">Unread</SelectItem>
              <SelectItem value="read">Read</SelectItem>
            </SelectContent>
          </Select>
        }
      />

      <div className="p-6">
        <div className="rounded-lg border border-border bg-surface">
          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-4 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
            <span className="w-2" />
            <span>Sender</span>
            <span className="hidden sm:block">Submitted</span>
          </div>

          <div className="divide-y divide-border">
            {isLoading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="grid grid-cols-[auto_1fr_auto] items-center gap-4 px-5 py-4">
                  <div className="h-2 w-2 rounded-full bg-surface-muted" />
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-28 animate-pulse rounded bg-surface-muted" />
                    <div className="h-3 w-40 animate-pulse rounded bg-surface-muted" />
                  </div>
                  <div className="hidden h-3.5 w-20 animate-pulse rounded bg-surface-muted sm:block" />
                </div>
              ))
            ) : list.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-muted-fg">
                {filter === "unread" ? "No unread messages." : "No messages found."}
              </p>
            ) : (
              list.map((msg) => (
                <button
                  key={msg.id}
                  onClick={() => openDetail(msg)}
                  className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-surface-muted cursor-pointer"
                >
                  <span className={`h-2 w-2 rounded-full shrink-0 ${!msg.read ? "bg-gold" : "bg-transparent"}`} />

                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-charcoal">{msg.name}</p>
                    <p className="truncate text-xs text-muted-fg">{msg.email}</p>
                  </div>

                  <span className="hidden text-xs text-muted-fg sm:block shrink-0">
                    {formatDate(msg.created_at)}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      <ContactDetailSheet
        message={selected}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
      />
    </>
  );
}
