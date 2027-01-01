"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/timezones";

export function GoogleSignInButton({
  nextPath = "/dashboard",
  label = "Continue with Google",
  className = "",
}: {
  nextPath?: string;
  label?: string;
  className?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGoogleSignIn() {
    setError(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const target = safeNextPath(nextPath, "/dashboard");
      const redirectTo = `${window.location.origin}/auth/confirm?next=${encodeURIComponent(target)}`;

      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          queryParams: {
            prompt: "select_account",
          },
        },
      });

      if (oauthError) {
        setError(oauthError.message);
        setLoading(false);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not start Google sign-in."
      );
      setLoading(false);
    }
  }

  return (
    <div className={`w-full ${className}`}>
      {error ? (
        <p
          role="alert"
          className="mb-3 rounded-[var(--r-s)] border-[3px] border-ink bg-[#ffdddd] px-3 py-2 text-sm font-bold text-[#6e0f0f]"
        >
          {error}
        </p>
      ) : null}

      <button
        type="button"
        disabled={loading}
        onClick={handleGoogleSignIn}
        className="bubble climb-btn w-full gap-3 bg-gradient-to-b from-[#ffffff] to-[#f1ebda] text-[#26160a]"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-5 shrink-0"
        >
          <path
            fill="#4285F4"
            d="M23.5 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.56-5.17 3.56-8.83Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.08.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.73-4.95H1.27v3.1A12 12 0 0 0 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.27 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.27a12 12 0 0 0 0 10.8l4-3.1Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.6l4 3.1C6.22 6.86 8.87 4.75 12 4.75Z"
          />
        </svg>
        <span>{loading ? "Opening Google..." : label}</span>
      </button>
    </div>
  );
}

