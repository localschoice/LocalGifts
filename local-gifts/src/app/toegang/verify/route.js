// Access code check for the app address (lib/siteHosts.js). The form on /toegang posts here; a correct code sets a cookie holding a hash
// of the code (never the code itself) and returns to the page the visitor asked for. Changing APP_ACCESS_CODE signs everyone out.
import { NextResponse } from 'next/server';
import { ACCESS_COOKIE, ACCESS_PATH, accessToken, safeNext } from '@/lib/siteHosts';

const NINETY_DAYS = 60 * 60 * 24 * 90;

export async function POST(request) {
  const form = await request.formData();
  const entered = String(form.get('code') || '').trim();
  const next = safeNext(form.get('next'));
  const code = process.env.APP_ACCESS_CODE || '';

  if (!code || entered !== code) {
    const back = new URL(ACCESS_PATH, request.url);
    back.searchParams.set('next', next);
    back.searchParams.set('fout', '1');
    return NextResponse.redirect(back, 303);
  }
  const res = NextResponse.redirect(new URL(next, request.url), 303);
  res.cookies.set(ACCESS_COOKIE, await accessToken(code), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: NINETY_DAYS,
  });
  return res;
}
