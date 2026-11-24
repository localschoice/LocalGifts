import { useQuery } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { categoryService } from "../services/categoryService";

// GET /api/categories — [{ id, name, slug, is_active, subcategories: [{ id, name, is_active }] }]
export function useCategories() {
  return useQuery({
    queryKey: keys.categories.all(),
    queryFn: () => categoryService.list(),
    staleTime: 1000 * 60 * 30,
  });
}
