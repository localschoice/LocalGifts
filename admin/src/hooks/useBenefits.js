import { useQuery } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { benefitsService } from "@/services/benefitsService";

export function useBenefits() {
  return useQuery({
    queryKey: keys.benefits.list(),
    queryFn: benefitsService.list,
  });
}
