import { apiFetch } from "../lib/api";

export const initiativeTipService = {
  send: (data) =>
    apiFetch("/api/initiative-tips", { method: "POST", body: JSON.stringify(data) }),
};
