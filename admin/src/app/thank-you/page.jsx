'use client';

import { CheckCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useRouter } from 'next/navigation';
import { useAuthContext } from '@/context/AuthContext';

export default function ThankYouPage() {
  const router = useRouter();
  const { user } = useAuthContext();

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-16 text-center">
      <CheckCircle className="mb-6 h-16 w-16 text-green-500" />
      <h1 className="mb-2 text-3xl font-bold">Payment successful!</h1>
      <p className="mb-8 text-muted-foreground">
        Your pass is active. Check your email for the confirmation and QR code.
      </p>
      {user?.role === 'customer' && (
        <Button onClick={() => router.push('/my-pass')}>
          View My Pass
        </Button>
      )}
    </div>
  );
}
