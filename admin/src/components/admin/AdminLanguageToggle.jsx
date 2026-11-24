"use client";

import { Loader2 } from "lucide-react";
import { useAdminLocale } from "@/lib/adminI18n/AdminLocaleProvider";

/** Review #24 - NL | EN switch for the LG admin portal; renders nothing in the classic /admin (no provider there). */
export default function AdminLanguageToggle() {
  const ctx = useAdminLocale();
  if (!ctx) return null;
  const { locale, setLocale, isSwitching } = ctx;
  const btn = (code, label) => (
    <button
      type="button"
      onClick={() => locale !== code && !isSwitching && setLocale(code)}
      aria-pressed={locale === code}
      disabled={isSwitching}
      data-no-translate
      className={`rounded-full px-2.5 py-1 transition-colors disabled:cursor-wait ${locale === code ? "bg-surface text-charcoal shadow-sm" : "text-muted-fg hover:text-charcoal"}`}
    >
      {label}
    </button>
  );
  return (
    <div role="group" aria-label="Language / Taal" aria-busy={isSwitching} data-no-translate className="mt-3 inline-flex items-center gap-0.5 rounded-full bg-surface-muted p-0.5 text-xs font-semibold">
      {isSwitching && <Loader2 size={12} className="ml-1.5 animate-spin text-muted-fg" aria-hidden="true" />}
      {btn("nl", "NL")}
      {btn("en", "EN")}
    </div>
  );
}
