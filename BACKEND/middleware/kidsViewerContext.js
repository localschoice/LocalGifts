import supabaseAdmin from '../config/supabaseAdmin.js';
import { runWithKidsViewer } from '../lib/kidsViewer.js';

/**
 * Kids preview access: for Kids requests only (world=kids on any /api/lg endpoint, /api/lg/kids/*, /api/lg/me/family/*) records who is
 * asking (signed-in email, or child mode), so kids.service.js can open Kids for the Admin preview list while Kids is not public.
 * Never blocks a request; every other request passes straight through without an auth lookup.
 */
const KIDS_PATH = /^\/api\/lg\/(kids|me\/family)(\/|$)/;
const CHILD_PATH = /^\/api\/lg\/kids\/child(\/|$)/;

export async function kidsViewerContext(req, res, next) {
  const path = (req.originalUrl ?? req.url ?? '').split('?')[0];
  const kidsRequest = req.query?.world === 'kids' || KIDS_PATH.test(path);
  if (!kidsRequest) return next();
  // Child mode: the child session itself is checked by requireChildSession; it can only be created by an adult who had Kids access.
  if (CHILD_PATH.test(path) && req.headers['x-lg-child-session']) return runWithKidsViewer({ child: true }, next);
  let email = null;
  try {
    let token = req.cookies?.customer_token;
    if (!token && req.headers.authorization?.startsWith('Bearer ')) token = req.headers.authorization.split(' ')[1];
    if (token) {
      const { data, error } = await supabaseAdmin.auth.getUser(token);
      if (!error && data?.user?.email) email = data.user.email;
    }
  } catch (err) {
    console.error('[kidsViewerContext] lookup failed (anonymous):', err.message);
  }
  return runWithKidsViewer({ email }, next);
}
