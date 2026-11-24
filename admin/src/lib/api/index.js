const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const REQUEST_TIMEOUT_MS = 25_000;
const UPLOAD_TIMEOUT_MS = 90_000;

function makeTokenStore(key) {
  return {
    get: () => (typeof window !== "undefined" ? localStorage.getItem(key) : null),
    set: (token) => localStorage.setItem(key, token),
    clear: () => localStorage.removeItem(key),
  };
}

// Admin sessions (admin_token) and customer/partner sessions (customer_token)
// are independent JWT systems. Each gets its own localStorage
// slot so both fallbacks below can coexist and be cleared independently.
export const tokenStore = makeTokenStore("admin_token");
export const customerTokenStore = makeTokenStore("customer_token");

export async function apiFetch(path, options = {}) {
  // Safari's ITP blocks cross-site cookies set via fetch responses, so the
  // httpOnly cookie the backend sets on login often never lands. Fall back to
  // an Authorization header using whichever token store matches this route —
  // admin routes validate a JWT_SECRET-signed token, everything else
  // validates the Supabase customer/partner session token.
  const token = path.startsWith("/api/admin") ? tokenStore.get() : customerTokenStore.get();
  const authHeader = token ? { Authorization: `Bearer ${token}` } : {};

  // Let the browser set the multipart boundary for FormData uploads — never
  // force application/json on them.
  const isFormData = options.body instanceof FormData;
  const baseHeaders = isFormData ? {} : { "Content-Type": "application/json" };

  // Destructure headers out of options so the ...restOptions spread below
  // does not overwrite the merged headers object we build on the next line.
  const { headers: _callerHeaders, ...restOptions } = options;

  // Client report 2026-11-02 ("Admin panel keeps freezing") — fetch has no
  // timeout of its own, so a hung backend call left a page spinning forever.
  // Abort after REQUEST_TIMEOUT_MS (longer for uploads) and surface a real
  // error the page can show/retry instead. A caller-supplied signal still wins.
  const controller = new AbortController();
  const timeoutMs = isFormData ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      credentials: "include",
      headers: { ...baseHeaders, ...authHeader, ..._callerHeaders },
      signal: controller.signal,
      ...restOptions,
    });
  } catch (cause) {
    const timedOut = controller.signal.aborted && !restOptions.signal?.aborted;
    const err = new Error(
      timedOut
        ? "The server took too long to respond. Please try again."
        : "Could not reach the server. Check your connection and try again."
    );
    err.status = 0;
    err.data = { error: timedOut ? "timeout" : "network_error" };
    err.cause = cause;
    throw err;
  } finally {
    clearTimeout(timer);
  }

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    const err = new Error(data?.message ?? `API error ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}
