'use client';

/**
 * Meer › Account (client answer 10, 19 Nov 2026: "Account should open the appropriate existing account settings. Please don't use
 * unrelated pages as placeholders."). Only existing account settings, nothing new: the signed-in email (read-only), the existing
 * password change (shared PasswordSection, also on Team & security), sign out, and the existing removal request on Help.
 */
import Link from 'next/link';
import { ChevronRight, LogOut, Mail } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { PasswordSection } from '@/components/business/PasswordSection';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

export default function BusinessAccountPage() {
  const { t } = useBusinessLocalization();
  const { session, signOut } = useAuth();
  const email = session?.user?.email ?? '';

  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader title={t('v2.more.account', 'Account')} backHref="/business/more" />
      <div className="space-y-6 p-4">
        <section className="space-y-1" data-testid="account-email">
          <h2 className="text-sm font-semibold text-navy">{t('v2.account.email', 'Email address')}</h2>
          <p className="flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2.5 text-sm text-navy"><Mail className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{email}</p>
          <p className="text-xs text-muted-foreground">{t('v2.account.emailHint', 'You sign in with this email address.')}</p>
        </section>

        <PasswordSection />

        <Link href="/business/more/help#account" className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-border px-3 text-sm font-semibold text-navy hover:bg-muted/40" data-testid="account-privacy">
          <span>{t('v2.account.privacy', 'Privacy & removal request')}</span>
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
        </Link>

        {signOut && (
          <button type="button" onClick={() => signOut()} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-destructive/30 text-sm font-semibold text-destructive hover:bg-destructive/5" data-testid="account-sign-out">
            <LogOut className="size-4" aria-hidden="true" />{t('v2.account.signOut', 'Sign out')}
          </button>
        )}
      </div>
    </div>
  );
}
