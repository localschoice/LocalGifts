import { apiFetch } from "../lib/api";

export const inquiryService = {
  send: (data) =>
    apiFetch("/api/inquiry", { method: "POST", body: JSON.stringify(data) }),
};
