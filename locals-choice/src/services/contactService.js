import { apiFetch } from "../lib/api";

export const contactService = {
  send: (data) =>
    apiFetch("/api/contact", { method: "POST", body: JSON.stringify(data) }),
};
