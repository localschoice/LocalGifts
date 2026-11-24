import { apiFetch } from "../lib/api";

export const categoryService = {
  list: () => apiFetch("/api/categories"),
};
