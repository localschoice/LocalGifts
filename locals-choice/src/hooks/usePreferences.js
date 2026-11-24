import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { preferencesService } from "../services/preferencesService";
import { useMe } from "./useAuth";

// GET /api/customer/preferences — { area_slugs, city_names, category_slugs,
// cuisine_names, notification_keys }, all [] for a brand-new customer.
export function usePreferences(options = {}) {
  const { data: me } = useMe();
  return useQuery({
    queryKey: keys.preferences.get(),
    queryFn: () => preferencesService.get(),
    enabled: !!me,
    ...options,
  });
}

// PATCH /api/customer/preferences — partial merge. Onboarding steps pass just
// their own field(s) plus `onboarding_step`; Settings > Preferences passes the
// full object with no `onboarding_step`.
export function useUpdatePreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch) => preferencesService.update(patch),
    onSuccess: (data, variables) => {
      qc.setQueryData(keys.preferences.get(), data);
      // The PATCH response mirrors GET /preferences (no onboarding_step in it),
      // so reflect the step we just confirmed saving into the /me cache ourselves.
      if (typeof variables?.onboarding_step === "number") {
        qc.setQueryData(keys.auth.me(), (prev) =>
          prev ? { ...prev, onboarding_step: variables.onboarding_step } : prev,
        );
      }
    },
  });
}
