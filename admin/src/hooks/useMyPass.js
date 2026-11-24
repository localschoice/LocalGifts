import { useQuery } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { myPassService } from "@/services/myPassService";

export function useMyPass({ enabled = true } = {}) {
  return useQuery({
    queryKey: keys.myPass.all(),
    queryFn: myPassService.get,
    enabled,
    retry: false,
  });
}
