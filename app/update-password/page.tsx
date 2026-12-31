"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthCard } from "@/components/auth-card";
import { createClient } from "@/lib/supabase/client";

export default function UpdatePasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updated, setUpdated] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        setError(updateError.message);
        return;
      }

      setUpdated(true);
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update password."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCard
      title="Set new password"
      subtitle="Choose a strong password for your CLIMB account."
      footer={
        <Link href="/login" className="font-extrabold underline">
          Back to Log in
        </Link>
      }
    >
      {updated ? (
        <p
          role="status"
          className="rounded-[var(--r-m)] border-[3px] border-ink bg-[#dcfce0] p-4 text-sm font-bold text-[#14531f]"
        >
          Password updated! Redirecting you to your dashboard...
        </p>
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
            <label
              htmlFor="new-password"
              className="mb-1 block text-sm font-extrabold"
            >
              New password
            </label>
            <p
              id="new-password-hint"
              className="mb-1 text-xs font-semibold text-muted-foreground"
            >
              At least 6 characters.
            </p>
            <input
              id="new-password"
              type="password"
              name="password"
              autoComplete="new-password"
              aria-describedby="new-password-hint"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="climb-input"
            />
          </div>

          <div>
            <label
              htmlFor="confirm-password"
              className="mb-1 block text-sm font-extrabold"
            >
              Confirm new password
            </label>
            <input
              id="confirm-password"
              type="password"
              name="confirm_password"
              autoComplete="new-password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="climb-input"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="bubble moss climb-btn mt-2 w-full"
          >
            {submitting ? "Updating password..." : "Update password"}
          </button>
        </form>
      )}
    </AuthCard>
  );
}

