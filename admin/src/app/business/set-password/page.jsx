"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import SetPasswordForm from "@/components/forms/SetPasswordForm";

function SetPasswordContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  return (
    <div className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        {token ? (
          <SetPasswordForm token={token} />
        ) : (
          <div className="rounded-lg border border-border bg-surface p-8 text-center shadow-sm">
            <p className="text-sm text-muted-fg">
              This link is missing its invite token. Please use the link from your invite email.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function SetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <SetPasswordContent />
    </Suspense>
  );
}
