import { useQuery } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { actionService } from "@/services/actionService";

// The queue changes whenever any admin handles something; keep it fresh without a manual reload.
export function useActionQueue({ enabled = true } = {}) {
  return useQuery({
    enabled,
    queryKey: keys.actions.queue(),
    queryFn: () => actionService.queue(),
    refetchInterval: 60_000,
  });
}
