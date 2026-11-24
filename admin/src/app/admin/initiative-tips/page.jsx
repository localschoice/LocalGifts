"use client";

import { useState } from "react";
import { useInitiativeTips } from "@/hooks/useInitiativeTips";
import PageHeader from "@/components/admin/PageHeader";
import InitiativeTipDetailSheet from "@/components/admin/InitiativeTipDetailSheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDate } from "@/utils";

const STATUS_STYLE = {
  new:      "bg-blue-50   text-blue-700   border-blue-200",
  reviewed: "bg-muted     text-muted-fg   border-border",
  maybe:    "bg-yellow-50 text-yellow-700 border-yellow-200",
  selected: "bg-green-50  text-green-700  border-green-200",
  rejected: "bg-red-50    text-red-600    border-red-200",
};

export default function InitiativeTipsPage() {
  const [filter, setFilter]         = useState("all");
  const [selectedId, setSelectedId] = useState(null);
  const [sheetOpen, setSheetOpen]   = useState(false);

  const params = filter !== "all" ? { status: filter } : {};

  const { data: tips, isLoading } = useInitiativeTips(params);
  const list = Array.isArray(tips) ? tips : [];
  const selected = list.find((tip) => tip.id === selectedId) ?? null;

  const openDetail = (tip) => {
    setSelectedId(tip.id);
    setSheetOpen(true);
  };

  return (
    <>
      <PageHeader
        title="Initiative Tips"
        description="Local initiatives visitors have tipped for attention."
        actions={
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-36 cursor-pointer">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="new">New</SelectItem>
              <SelectItem value="reviewed">Reviewed</SelectItem>
              <SelectItem value="maybe">Maybe</SelectItem>
              <SelectItem value="selected">Selected</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
            </SelectContent>
          </Select>
        }
      />

      <div className="p-6">
        <div className="rounded-lg border border-border bg-surface">
          <div className="grid grid-cols-[1fr_auto_auto_auto_auto] items-center gap-4 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
            <span>Initiative</span>
            <span className="hidden sm:block">Type</span>
            <span className="hidden sm:block">City/Area</span>
            <span className="hidden sm:block">Status</span>
            <span className="hidden sm:block">Submitted</span>
          </div>

          <div className="divide-y divide-border">
            {isLoading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="grid grid-cols-[1fr_auto_auto_auto_auto] items-center gap-4 px-5 py-4">
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-32 animate-pulse rounded bg-surface-muted" />
                    <div className="h-3 w-44 animate-pulse rounded bg-surface-muted" />
                  </div>
                  <div className="hidden h-3.5 w-20 animate-pulse rounded bg-surface-muted sm:block" />
                  <div className="hidden h-3.5 w-16 animate-pulse rounded bg-surface-muted sm:block" />
                  <div className="hidden h-3.5 w-16 animate-pulse rounded bg-surface-muted sm:block" />
                  <div className="hidden h-3.5 w-20 animate-pulse rounded bg-surface-muted sm:block" />
                </div>
              ))
            ) : list.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-muted-fg">
                {filter === "all" ? "No initiative tips yet." : `No ${filter} initiative tips.`}
              </p>
            ) : (
              list.map((tip) => (
                <button
                  key={tip.id}
                  onClick={() => openDetail(tip)}
                  className="grid w-full grid-cols-[1fr_auto_auto_auto_auto] items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-surface-muted cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-charcoal">{tip.initiative_name}</p>
                    <p className="truncate text-xs text-muted-fg">{tip.reason}</p>
                  </div>

                  <span className="hidden truncate text-xs text-muted-fg sm:block shrink-0 max-w-[120px]">
                    {tip.initiative_type}
                  </span>

                  <span className="hidden text-xs text-muted-fg sm:block shrink-0">
                    {tip.city_area}
                  </span>

                  <span className={`hidden shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium capitalize sm:inline-flex ${STATUS_STYLE[tip.status] ?? "bg-muted text-muted-fg border-border"}`}>
                    {tip.status}
                  </span>

                  <span className="hidden text-xs text-muted-fg sm:block shrink-0">
                    {formatDate(tip.created_at)}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      <InitiativeTipDetailSheet
        tip={selected}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
      />
    </>
  );
}
