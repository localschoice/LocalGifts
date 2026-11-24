"use client";

import { useState } from "react";
import { useInquiries } from "@/hooks/useInquiries";
import PageHeader from "@/components/admin/PageHeader";
import InquiryDetailSheet from "@/components/admin/InquiryDetailSheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDate } from "@/utils";

export default function InquiriesPage() {
  const [filter, setFilter]             = useState("unread");
  const [selected, setSelected]         = useState(null);
  const [sheetOpen, setSheetOpen]       = useState(false);

  const params = {
    ...(filter === "unread" && { read: false }),
    ...(filter === "read"   && { read: true }),
  };

  const { data: inquiries, isLoading } = useInquiries(params);
  const list = Array.isArray(inquiries) ? inquiries : [];

  const openDetail = (inquiry) => {
    setSelected(inquiry);
    setSheetOpen(true);
  };

  return (
    <>
      <PageHeader
        title="Inquiries"
        description="Business and partner inquiries submitted via the site."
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
          {/* Table header */}
          <div className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-4 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
            <span className="w-2" />
            <span>Business</span>
            <span className="hidden sm:block">Source</span>
            <span className="hidden sm:block">Submitted</span>
          </div>

          {/* Rows */}
          <div className="divide-y divide-border">
            {isLoading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-4 px-5 py-4">
                  <div className="h-2 w-2 rounded-full bg-surface-muted" />
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-32 animate-pulse rounded bg-surface-muted" />
                    <div className="h-3 w-44 animate-pulse rounded bg-surface-muted" />
                  </div>
                  <div className="hidden h-3.5 w-16 animate-pulse rounded bg-surface-muted sm:block" />
                  <div className="hidden h-3.5 w-20 animate-pulse rounded bg-surface-muted sm:block" />
                </div>
              ))
            ) : list.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-muted-fg">
                {filter === "unread" ? "No unread inquiries." : "No inquiries found."}
              </p>
            ) : (
              list.map((inquiry) => (
                <button
                  key={inquiry.id}
                  onClick={() => openDetail(inquiry)}
                  className="grid w-full grid-cols-[auto_1fr_auto_auto] items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-surface-muted cursor-pointer"
                >
                  {/* Unread dot */}
                  <span className={`h-2 w-2 rounded-full shrink-0 ${!inquiry.read ? "bg-gold" : "bg-transparent"}`} />

                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-charcoal">{inquiry.business_name}</p>
                    <p className="truncate text-xs text-muted-fg">{inquiry.contact_name} · {inquiry.email}</p>
                  </div>

                  <span className={`hidden shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium sm:inline-flex ${
                    inquiry.source === "partner"
                      ? "bg-gold/10 text-gold border-gold/20"
                      : "bg-muted text-muted-fg border-border"
                  }`}>
                    {inquiry.source === "partner" ? "Partner" : "General"}
                  </span>

                  <span className="hidden text-xs text-muted-fg sm:block shrink-0">
                    {formatDate(inquiry.created_at)}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      <InquiryDetailSheet
        inquiry={selected}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
      />
    </>
  );
}
