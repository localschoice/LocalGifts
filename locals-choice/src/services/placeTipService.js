import { apiFetch } from "../lib/api";

export const placeTipService = {
  send: (data) =>
    apiFetch("/api/place-tips", { method: "POST", body: JSON.stringify(data) }),
};
