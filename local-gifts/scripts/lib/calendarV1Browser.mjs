// Gift Calendar v1 - a signed-in customer browser with every API call mocked (nothing leaves localhost). Shared by verify-calendar-v1-views.mjs.
import { chromium } from 'playwright';
import { calendarResponse, upcomingResponse, PERSONAL_DATES } from './calendarV1Fixtures.mjs';

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400 * 400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };

export async function launch() { return chromium.launch(); }

export async function openCalendar(browser, { app, width, locale, path = '/calendar', fixtures = {} }) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 900 ? 900 : 760 } });
  await ctx.clock.setFixedTime(new Date('2026-12-01T10:00:00+01:00'));
  await ctx.addInitScript(({ l, s }) => {
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
  }, { l: locale, s: SESSION });
  const st = { writes: [], calendarCalls: [] };
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    if (m !== 'GET') { st.writes.push({ m, p }); return m === 'DELETE' ? route.fulfill({ status: 204, headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true' } }) : json({}); }
    if (p === '/api/lg/calendar') {
      const month = url.searchParams.get('month');
      st.calendarCalls.push(month);
      return json(fixtures.calendar ? fixtures.calendar(month) : month ? calendarResponse(month) : upcomingResponse());
    }
    if (p === '/api/lg/me/calendar/dates') return json({ dates: PERSONAL_DATES });
    if (p === '/api/lg/me/calendar/people') return json({ people: [] });
    if (p === '/api/lg/me/calendar/holiday-preferences') return json({ holidays: [] });
    if (p === '/api/lg/me/calendar/reminder-settings') return json({ reminders_enabled: true, reminder_timing: '1_week', channel_email: true, channel_in_app: true });
    if (p === '/api/activities') return json({ activities: [], unread_count: 0 });
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') return json({ id: 'user-a', email: USER.email, first_name: 'QA', onboarding_completed_at: '2026-01-01T00:00:00Z' });
    if (p === '/api/business/me') return json({ error: 'not_a_business' }, 403);
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(120000);
  await page.goto(`${app}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId('calendar-view-toggle').waitFor({ timeout: 180000 });
  return { ctx, page, st, errs };
}
