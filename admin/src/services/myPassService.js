import { apiFetch } from "@/lib/api";

export const myPassService = {
  get: () => apiFetch("/api/customer/pass"),
};
