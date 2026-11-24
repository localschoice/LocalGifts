import { apiFetch } from "../lib/api";

export const paymentsService = {
  invoices: () => apiFetch("/api/customer/invoices"),
};
