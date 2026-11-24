'use client';

/**
 * AuthProvider — the single source of truth for auth state in this app.
 *
 * Wraps Supabase's own session lifecycle (`onAuthStateChange`) in a React
 * context so every component can read `{ session, user, loading }` without
 * re-subscribing. Session persistence/refresh is entirely the Supabase SDK's
 * job (see src/lib/supabase/client.js) — this file never reads/writes
 * localStorage or cookies directly, and never hand-rolls token refresh.
 *
 * `signIn`/`signOut` are thin wrappers so components call one hook
 * (`useAuth()`) instead of importing the Supabase client directly — keeps
 * the auth surface in one place, same reasoning as this codebase's backend
 * convention of centralizing a concern in one service file.
 */
import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { useGiftWizardStore } from '@/stores/giftWizardStore';
import { useLocationStore } from '@/stores/locationStore';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState(null);
  // `loading` is true until the very first session check resolves — used
  // by AuthGuard to avoid redirecting to /sign-in before we've actually
  // had a chance to read a persisted session from localStorage.
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setLoading(false);
    });

    // Fires on sign-in, sign-out, and token refresh — the SDK's own
    // mechanism, not a custom polling/refresh loop.
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data.session;
  }, []);

  // Logout/resume fix, direct project request — real gap found: this used
  // to only clear the Supabase SDK's own token, leaving the ENTIRE React
  // Query cache (business dashboard data, `['business-session']`, sales,
  // gifts, payouts — everything) and two client-only Zustand stores
  // (`giftWizardStore`'s in-progress Gift draft, `locationStore`'s
  // selected location) sitting in memory/storage. AuthGuard.jsx's own
  // narrow `lastUserId`-triggered invalidation only ever covered ONE query
  // key (`['business-session']`) — a real, different business logging in
  // on the same browser tab could briefly see a previous account's cached
  // role/permissions (`useSession`, now unified onto that same key — see
  // its own doc comment) or, worse, land in the middle of an unrelated
  // Gift-creation draft that was never theirs. "Logout must... not remove
  // saved progress or business records" is about the REAL, backend-saved
  // data (locations/gifts/onboarding status) — untouched by any of this,
  // since it's read fresh from the server on next login regardless; this
  // only clears CLIENT-side caches of a session that no longer exists.
  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    useGiftWizardStore.getState().reset();
    useLocationStore.getState().setLocationId(null);
  }, [queryClient]);

  const value = {
    session,
    user: session?.user ?? null,
    accessToken: session?.access_token ?? null,
    loading,
    signIn,
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
