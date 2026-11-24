'use client';

/**
 * The business account's password change (Supabase Auth's own client-side `updateUser({ password })`, as TASK 10 set up). Moved out of
 * the owner-only Team & security page (20 Nov 2026) so Meer › Account can offer the same form to every business user.
 */
import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/lib/supabase/client';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

export function PasswordSection() {
  const { t } = useBusinessLocalization();
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState(null); // { ok: boolean, message: string } | null
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setStatus(null);
    if (password.length < 8) {
      setStatus({ ok: false, message: t('settings.team.passwordTooShort', 'Password must be at least 8 characters.') });
      return;
    }
    setBusy(true);
    // Supabase Auth's own client-side password update — same architecture
    // TASK 10 established for this app's auth (no custom backend password
    // endpoint exists or is needed).
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) {
      setStatus({ ok: false, message: error.message });
    } else {
      setStatus({ ok: true, message: t('settings.team.passwordUpdated', 'Password updated.') });
      setPassword('');
    }
  }

  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-navy">{t('settings.team.passwordHeading', 'Password')}</h2>
      <form onSubmit={submit} className="space-y-2">
        <Input type="password" placeholder={t('settings.team.newPasswordPlaceholder', 'New password')} value={password} onChange={(e) => setPassword(e.target.value)} />
        <AnimatePresence>
          {status && (
            <motion.p
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className={`text-xs ${status.ok ? 'text-success' : 'text-destructive'}`}
            >
              {status.message}
            </motion.p>
          )}
        </AnimatePresence>
        <Button type="submit" variant="outline" disabled={busy || !password} className="w-full">
          {busy ? t('settings.team.updating', 'Updating…') : t('settings.team.updatePassword', 'Update password')}
        </Button>
      </form>
    </section>
  );
}
