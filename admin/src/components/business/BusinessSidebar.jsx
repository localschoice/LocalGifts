"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, MapPin, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { useBusinessLocations, useBusinessSession } from "@/hooks/useBusiness";
import { useSelectedLocationStore } from "@/store/useSelectedLocationStore";
import { canAccessPage } from "@/lib/businessAccess";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { businessNavItems } from "./businessNav";

function initialsOf(name) {
  if (!name) return "LC";
  const parts = name.trim().split(/\s+/);
  const chars = parts.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "");
  return chars.join("") || "LC";
}

export default function BusinessSidebar({ onNavigate, onClose }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { data: session } = useBusinessSession();
  const { data: locations, isLoading: locationsLoading } = useBusinessLocations();
  const visibleNavItems = businessNavItems.filter((item) => canAccessPage(session, item.page));
  const selectedLocationId = useSelectedLocationStore((s) => s.selectedLocationId);
  const setSelectedLocationId = useSelectedLocationStore((s) => s.setSelectedLocationId);

  // Default to the first location once the list loads, and fall back to it
  // if a previously-persisted selection no longer belongs to this partner.
  useEffect(() => {
    if (!locations?.length) return;
    const stillValid = locations.some((loc) => loc.id === selectedLocationId);
    if (!stillValid) setSelectedLocationId(locations[0].id);
  }, [locations, selectedLocationId, setSelectedLocationId]);

  const isActive = (item) =>
    item.exact ? pathname === item.href : pathname.startsWith(item.href);

  const handleLogout = async () => {
    await logout();
    router.push("/");
  };

  return (
    <aside className="flex h-full w-56 flex-col border-r border-border bg-surface">
      {/* Logo */}
      <div className="flex h-14 items-center justify-between border-b border-border px-5">
        <Link href="/business" onClick={onNavigate} className="text-base font-semibold tracking-tight">
          Locals<span className="text-gold" data-no-translate>Choice</span>
          <span className="ml-1.5 text-xs font-normal text-muted-fg">Business OS</span>
        </Link>
        {onClose && (
          <button
            onClick={onClose}
            className="rounded-md p-1 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors"
            aria-label="Close menu"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Business card */}
      <div className="mx-3 mt-3 mb-1 flex items-center gap-2.5 rounded-md border border-border bg-surface-muted px-3 py-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gold/50 text-xs font-semibold text-gold">
          {initialsOf(user?.name)}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-charcoal">{user?.name ?? "Your business"}</p>
          {locationsLoading ? (
            <div className="mt-1 h-5 w-28 animate-pulse rounded-[7px] bg-border" />
          ) : locations?.length ? (
            <Select value={selectedLocationId ?? undefined} onValueChange={setSelectedLocationId}>
              <SelectTrigger
                size="sm"
                className="mt-0.5 h-6 w-full min-w-0 justify-start gap-1.5 rounded-[7px] border border-border/70 bg-surface px-1.5 text-xs font-medium text-charcoal shadow-none transition-colors hover:border-gold/50 hover:bg-surface-muted cursor-pointer [&_svg:not([class*='size-'])]:size-3"
              >
                <MapPin size={11} className="shrink-0 text-gold" />
                <SelectValue placeholder="Select location" />
              </SelectTrigger>
              <SelectContent align="start" className="min-w-44 rounded-[10px] p-1">
                {locations.map((loc) => (
                  <SelectItem key={loc.id} value={loc.id} className="rounded-[7px] py-1.5 text-xs">
                    {loc.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <p className="truncate text-xs text-muted-fg">No locations linked</p>
          )}
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-3">
        <ul className="space-y-0.5 px-2">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors",
                    active
                      ? "bg-gold/10 font-medium text-charcoal"
                      : "text-muted-fg hover:bg-surface-muted hover:text-charcoal"
                  )}
                >
                  <Icon size={16} className={active ? "text-gold" : ""} />
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.badge != null && (
                    <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-gold px-1.5 text-[11px] font-semibold text-black">
                      {item.badge}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Footer */}
      <div className="border-t border-border px-4 py-3">
        <p className="truncate text-xs text-muted-fg">{user?.email}</p>
        <button
          onClick={handleLogout}
          className="mt-2 flex cursor-pointer items-center gap-1.5 text-xs text-muted-fg hover:text-charcoal transition-colors"
        >
          <LogOut size={13} />
          Sign out
        </button>
      </div>
    </aside>
  );
}
