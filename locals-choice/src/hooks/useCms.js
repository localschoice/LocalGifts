import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { cmsService } from "../services/cmsService";
import { useLocale } from "../context/LocaleContext";

/**
 * useCmsPage(prefix)
 * Returns t(keySuffix, fallback) for the given prefix + current locale.
 * Fallback is returned instantly while loading — no loading states needed.
 * Locale toggle auto-invalidates all CMS queries via the query key.
 */
export function useCmsPage(prefix) {
  const { locale } = useLocale();

  const { data = {} } = useQuery({
    queryKey: keys.cms.page(prefix, locale),
    queryFn:  () => cmsService.getByPrefix(prefix, locale),
    staleTime: 5 * 60 * 1000,
  });

  return useCallback(
    (keySuffix, fallback = "") => data[`${prefix}.${keySuffix}`] ?? fallback,
    [data, prefix]
  );
}
