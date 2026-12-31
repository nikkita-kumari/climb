"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AuthCard } from "@/components/auth-card";
import { createClient } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const supabase = createClient();
      const redirectTo = `${window.location.origin}/auth/confirm?type=recovery&next=/update-password`;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo }
      );

      if (resetError) {
        setError(resetError.message);
        return;
      }

      setSent(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not send reset email."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCard
      title="Forgot password"
      subtitle="We'll email you a link to set a new password."
      footer={
        <Link href="/login" className="font-extrabold underline">
          Back to Log in
        </Link>
      }
    >
      {sent ? (
        <div
          role="status"
          className="rounded-[var(--r-m)] border-[3px] border-ink bg-[#dff4ff] p-4 text-[#0c3f6e]"
        >
          <p className="font-extrabold">Reset link sent</p>
          <p className="mt-1 text-sm font-semibold">
            If an account exists for <strong>{email.trim()}</strong>, check your
            inbox for a password reset link.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <p
              role="alert"
              className="rounded-[var(--r-s)] border-[3px] border-ink bg-[#ffdddd] px-3 py-2 text-sm font-bold text-[#6e0f0f]"
            >
              {error}
            </p>
          ) : null}

          <div>
            <label htmlFor="email" className="mb-1 block text-sm font-extrabold">
              Email
            </label>
            <input
              id="email"
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="climb-input"
              placeholder="you@example.com"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="bubble grape climb-btn mt-2 w-full"
          >
            {submitting ? "Sending link..." : "Send reset link"}
          </button>
        </form>
      )}
    </AuthCard>
  );
}

