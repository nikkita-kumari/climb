"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth-card";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { safeNextPath } from "@/lib/timezones";

function LoginContent() {
  const searchParams = useSearchParams();
  const urlError = searchParams.get("error");
  const nextPath = safeNextPath(searchParams.get("next"), "/dashboard");

  return (
    <div className="space-y-4">
      {urlError ? (
        <p
          role="alert"
          className="rounded-[var(--r-s)] border-[3px] border-ink bg-[#ffdddd] px-3 py-2 text-sm font-bold text-[#6e0f0f]"
        >
          {urlError}
        </p>
      ) : null}

      <GoogleSignInButton nextPath={nextPath} label="Continue with Google" />
    </div>
  );
}

export default function LoginPage() {
  return (
    <AuthCard
      title="Sign in to CLIMB"
      subtitle="Use your Google account to plan today, score your marks, and climb with friends."
    >
      <Suspense fallback={<p className="text-sm font-semibold">Loading...</p>}>
        <LoginContent />
      </Suspense>
    </AuthCard>
  );
}
