'use client';

import { useAuthContext } from '@/context/AuthContext';
import { useMyPass } from '@/hooks/useMyPass';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';

export default function MyPassPage() {
  const { user, loading: authLoading } = useAuthContext();
  const router = useRouter();

  useEffect(() => {
    if (!authLoading && user?.role !== 'customer') {
      router.replace('/login');
    }
  }, [authLoading, user, router]);

  const { data: pass, isLoading, isError } = useMyPass({
    enabled: !authLoading && user?.role === 'customer',
  });

  if (authLoading || isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center py-16">
        <p className="text-muted-foreground">Loading your pass…</p>
      </div>
    );
  }

  if (isError || !pass) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-16 text-center">
        <p className="text-muted-foreground">No active pass found. Check your email or purchase a pass.</p>
      </div>
    );
  }

  const expiresAt = new Date(pass.expiration_date).toLocaleDateString('nl-NL', {
    year: 'numeric', month: 'long', day: 'numeric',
  });

  return (
    <div className="flex flex-1 flex-col items-center px-4 py-12">
      <div className="w-full max-w-sm rounded-2xl border bg-card p-8 shadow-sm text-center space-y-6">
        <div>
          <h1 className="text-2xl font-bold">{pass.name}</h1>
          <p className="text-sm text-muted-foreground mt-1">{pass.description}</p>
        </div>

        <QRCodeSVG
          value={`${process.env.NEXT_PUBLIC_API_URL}/api/passes/validate/${pass.pass_id}`}
          size={200}
          className="mx-auto"
        />

        <div className="space-y-1 text-sm">
          <p className="text-muted-foreground">Valid until</p>
          <p className="font-semibold">{expiresAt}</p>
        </div>

        {pass.referral_link && (
          <div className="space-y-1 text-sm border-t pt-4">
            <p className="text-muted-foreground">Share & earn rewards</p>
            <p className="font-mono text-xs break-all">{pass.referral_link}</p>
          </div>
        )}
      </div>
    </div>
  );
}
