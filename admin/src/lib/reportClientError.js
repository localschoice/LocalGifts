import { tokenStore } from "@/lib/api";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

/**
 * Best-effort crash report to POST /api/admin/client-errors (admin-only), so
 * a frontend crash shows up in the backend's runtime logs next to the API
 * calls around it. Never throws and never blocks the UI — logging failing
 * must not make the error screen itself fail.
 */
export function reportClientError(error, context = {}) {
  console.error(error);
  try {
    const token = tokenStore.get();
    if (!token) return;
    fetch(`${BASE_URL}/api/admin/client-errors`, {
      method: "POST",
      keepalive: true,
      credentials: "include",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        message: String(error?.message ?? error).slice(0, 500),
        digest: error?.digest,
        stack: String(error?.stack ?? "").slice(0, 2000),
        path: window.location.pathname,
        ...context,
      }),
    }).catch(() => {});
  } catch {
    // ignore — reporting is best effort
  }
}
