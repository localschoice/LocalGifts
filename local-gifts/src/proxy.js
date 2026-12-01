// Shoppable collections (brief 1 Dec 2026, #10): an unknown or inactive collection must answer with a real 404 status. The page itself
// calls notFound(), but its response has already started streaming (metadata streams), so the status would stay 200. The existence
// check therefore runs here, before rendering. Any other answer (or an unreachable API) lets the page render as before.
import { NextResponse } from 'next/server';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export async function proxy(request) {
  const slug = request.nextUrl.pathname.split('/')[2];
  if (!slug) return NextResponse.next();
  try {
    const res = await fetch(`${API}/api/lg/collections/${encodeURIComponent(decodeURIComponent(slug))}?limit=1`, { signal: AbortSignal.timeout(3000) });
    if (res.status === 404) return NextResponse.rewrite(new URL('/collections/__not-found__/missing', request.url), { status: 404 });
  } catch {
    // API unreachable or slow: the page loads and shows its own state
  }
  return NextResponse.next();
}

export const config = {
  matcher: '/collections/:slug',
};
