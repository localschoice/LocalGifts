import { apiFetch } from "../lib/api";

export const areaService = {
  list: () => apiFetch("/api/areas"),
};
