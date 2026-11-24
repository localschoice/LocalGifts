/**
 * Supabase browser client — the real auth backbone for this app.
 *
 * ⚠️ TASK 24 (Unified Login): this is now the ONE shared client for BOTH
 * the merchant Business app (`useAuth()`/`AuthProvider.jsx`, TASK 10, the
 * original owner of this file) and the customer app
 * (`useCustomerAuth()`/`CustomerAuthProvider.jsx`, TASK 22). A merchant
 * owner and a customer signing in are the same Supabase identity wearing
 * two different role hats, not two different accounts — see
 * CustomerAuthProvider.jsx's own header comment for the full reasoning
 * behind retiring the separate `customerClient.js` this task deleted. One
 * client means one `localStorage` session: signing in through either
 * app's own sign-in flow is immediately visible to both.
 *

 * Architecture decision (Phase 4, TASK 10 — see GUIDE.md's "Auth
 * Architecture" section for the full reasoning): this app authenticates via
 * Supabase Auth DIRECTLY, client-side — not through the backend's
 * `/api/auth/login` (which only sets httpOnly cookies scoped to the
 * backend's own origin; those cookies are fragile/unusable from a genuinely
 * separate frontend domain, which is exactly what this standalone app is).
 *
 * Session persistence: the SDK's own default (browser `localStorage`,
 * `persistSession: true`) — not a custom cookie scheme, not hand-rolled
 * storage. `autoRefreshToken: true` lets the SDK refresh the access token
 * in the background on its own; nothing here re-implements that. See
 * src/lib/auth/AuthProvider.jsx for how the rest of the app observes
 * session changes (`onAuthStateChange`), which is also entirely the SDK's
 * own mechanism.
 */
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  // Fail loudly rather than silently constructing a client that will
  // mysteriously reject every request — this project's .env already has
  // real values (verified against BACKEND/.env's own SUPABASE_URL/
  // SUPABASE_PUBLISHABLE_KEY, which match), so hitting this in practice
  // means the env file itself is missing or was edited incorrectly.
  throw new Error(
    'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY — check .env'
  );
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});
