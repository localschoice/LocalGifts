/** Server-side read of the public invitation for the link preview (metadata + Open Graph image). Never cached; null on any failure. */
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export async function fetchPublicInvite(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(token)) return null;
  try {
    const res = await fetch(`${API}/api/lg/invite/${encodeURIComponent(token)}`, { cache: 'no-store', signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
