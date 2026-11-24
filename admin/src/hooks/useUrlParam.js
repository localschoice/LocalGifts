"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * A single filter value kept in the URL (`?key=value`) instead of component
 * state, so dashboard cards can deep-link to a filtered list, a filtered view
 * survives refresh/back, and can be shared. The fallback (default) value is
 * never written to the URL.
 */
export function useUrlParam(key, fallback = "") {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const value = searchParams.get(key) ?? fallback;

  const setValue = useCallback(
    (next) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next == null || next === "" || next === fallback) params.delete(key);
      else params.set(key, next);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [key, fallback, pathname, router, searchParams]
  );

  return [value, setValue];
}
