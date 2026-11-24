import { safeGet, safeSet, safeRemove } from "../safeStorage";

const BASE_URL = process.env.REACT_APP_API_URL ?? "http://localhost:3001";

const TOKEN_KEY = "lc_access_token";

export function setAccessToken(token) {
  if (token) safeSet(TOKEN_KEY, token);
  else safeRemove(TOKEN_KEY);
}

export function getAccessToken() {
  return safeGet(TOKEN_KEY);
}

export async function apiFetch(path, options = {}) {
  const token = getAccessToken();
  const headers = { "Content-Type": "application/json", ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, {
    credentials: "include",
    ...options,
    headers,
  });

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    const err = new Error(data?.message ?? `API error ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}
