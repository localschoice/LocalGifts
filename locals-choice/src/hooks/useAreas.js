import { useQuery } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { areaService } from "../services/areaService";

// GET /api/areas — [{ id, name, coordinates: {lat,lng}|null, cities: [{ id, name, coordinates: {lat,lng}|null }] }]
export function useAreas() {
  return useQuery({
    queryKey: keys.areas.all(),
    queryFn: () => areaService.list(),
    staleTime: 1000 * 60 * 30,
  });
}
