import { apiFetch } from "../lib/api";

export const authService = {
  me: () => apiFetch("/api/customer/me"),

  customerPass: () => apiFetch("/api/customer/pass"),

  login: (data) =>
    apiFetch("/api/auth/login", { method: "POST", body: JSON.stringify(data) }),

  logout: () =>
    apiFetch("/api/auth/logout", { method: "POST" }),

  register: (data) =>
    apiFetch("/api/auth/register", { method: "POST", body: JSON.stringify(data) }),

  forgotPassword: (data) =>
    apiFetch("/api/auth/forgot-password", { method: "POST", body: JSON.stringify(data) }),

  resetPassword: (data) =>
    apiFetch("/api/auth/reset-password", { method: "POST", body: JSON.stringify(data) }),

  deleteAccount: (data) =>
    apiFetch("/api/customer/me", { method: "DELETE", body: JSON.stringify(data) }),
};
