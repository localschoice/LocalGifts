"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { reportClientError } from "@/lib/reportClientError";

/**
 * Shared body for the admin's route error boundaries (app/<area>/error.jsx).
 * Client report 2026-11-02 ("Admin panel keeps freezing") — a render crash
 * used to leave a blank/frozen page with nothing logged anywhere. Now the
 * page shows a way out, and the crash is reported to the backend log.
 */
export default function RouteErrorFallback({ error, unstable_retry }) {
  useEffect(() => {
    reportClientError(error, { boundary: "route" });
  }, [error]);

  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-16 text-center">
      <AlertTriangle className="size-8 text-destructive" aria-hidden="true" />
      <p className="text-sm font-medium text-charcoal">This page ran into a problem.</p>
      <p className="text-xs text-muted-fg">
        The error has been logged. Try again, and if it keeps happening, reload the page.
      </p>
      <div className="flex gap-2">
        <button
          onClick={() => unstable_retry()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-charcoal px-3 py-1.5 text-sm font-medium text-white hover:opacity-90"
        >
          <RotateCcw className="size-4" aria-hidden="true" /> Try again
        </button>
        <button
          onClick={() => window.location.reload()}
          className="cursor-pointer rounded-lg border border-border bg-surface px-3 py-1.5 text-sm font-medium text-charcoal hover:bg-surface-muted"
        >
          Reload page
        </button>
      </div>
    </div>
  );
}
