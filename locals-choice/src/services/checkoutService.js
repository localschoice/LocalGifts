import { apiFetch } from "../lib/api";

export const checkoutService = {
  initiate: (data) =>
    apiFetch("/api/checkout", { method: "POST", body: JSON.stringify(data) }),

  preview: (code, passType, billingOption) => {
    const params = new URLSearchParams({ code, pass_type: passType });
    if (billingOption) params.set("billing_option", billingOption);
    return apiFetch(`/api/checkout/preview?${params.toString()}`);
  },
};
