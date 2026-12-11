// 1. Launch domains (11 Dec 2026, lib/siteHosts.js): which page each address shows, and the access code on the app address
//    (only while APP_ACCESS_CODE is set).
// 2. Shoppable collections (brief 1 Dec 2026, #10): an unknown or inactive collection must answer with a real 404 status. The page itself
//    calls notFound(), but its response has already started streaming (metadata streams), so the status would stay 200. The existence
//    check therefore runs here, before rendering. Any other answer (or an unreachable API) lets the page render as before.
import { NextResponse } from 'next/server';
import { ACCESS_COOKIE, ACCESS_PATH, accessToken, routeForHost } from '@/lib/siteHosts';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

async function collectionCheck(request) {
  const slug = request.nextUrl.pathname.split('/')[2];
  if (!slug) return null;
  try {
    const res = await fetch(`${API}/api/lg/collections/${encodeURIComponent(decodeURIComponent(slug))}?limit=1`, { signal: AbortSignal.timeout(3000) });
    if (res.status === 404) return NextResponse.rewrite(new URL('/collections/__not-found__/missing', request.url), { status: 404 });
  } catch {
    // API unreachable or slow: the page loads and shows its own state
  }
  return null;
}

function noindex(res) {
  res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return res;
}

export async function proxy(request) {
  const { pathname, search } = request.nextUrl;
  const code = process.env.APP_ACCESS_CODE || '';
  const cookie = request.cookies.get(ACCESS_COOKIE)?.value;
  const hasAccess = !!code && !!cookie && cookie === (await accessToken(code));

  const route = routeForHost({ host: request.headers.get('host'), path: pathname, search, accessRequired: !!code, hasAccess });

  if (route.type === 'redirect') return NextResponse.redirect(route.url, 307);
  if (route.type === 'rewrite') return NextResponse.rewrite(new URL(route.path, request.url));
  if (route.type === 'gate') {
    const url = new URL(ACCESS_PATH, request.url);
    url.search = '';
    url.searchParams.set('next', `${pathname}${search}`);
    return noindex(NextResponse.redirect(url, 307));
  }

  if (pathname.startsWith('/collections/')) {
    const notFound = await collectionCheck(request);
    if (notFound) return route.noindex ? noindex(notFound) : notFound;
  }
  const res = NextResponse.next();
  return route.noindex ? noindex(res) : res;
}

export const config = {
  // Every page, not static files, image optimisation or files with an extension (images, fonts, robots.txt, sitemap).
  matcher: ['/((?!_next/static|_next/image|.*\\.[a-zA-Z0-9]+$).*)'],
};
