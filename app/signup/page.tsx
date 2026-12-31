"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useMemo,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { AuthCard } from "@/components/auth-card";
import { createClient } from "@/lib/supabase/client";
import { getBrowserTimeZone, getTimeZoneOptions } from "@/lib/timezones";

const noopSubscribe = () => () => {};

export default function SignupPage() {
  const router = useRouter();
  const detectedTz = useSyncExternalStore(
    noopSubscribe,
    getBrowserTimeZone,
    () => "UTC"
  );
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [timeZoneOverride, setTimeZoneOverride] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);

  const timeZone = timeZoneOverride ?? detectedTz;
  const tzOptions = useMemo(() => getTimeZoneOptions(timeZone), [timeZone]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setError("Please enter a display name.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createClient();
      const emailRedirectTo = `${window.location.origin}/auth/confirm?next=/dashboard`;
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo,
          data: {
            display_name: trimmedName,
            time_zone: timeZone,
          },
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        return;
      }

      if (data.session) {
        router.push("/dashboard");
        router.refresh();
        return;
      }

      setConfirmationSent(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create your account."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCard
      title="Create account"
      subtitle="Plan 100 marks each day and climb with friends."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-extrabold underline">
            Log in
          </Link>
        </>
      }
    >
      {confirmationSent ? (
        <div
          role="status"
          className="rounded-[var(--r-m)] border-[3px] border-ink bg-[#dcfce0] p-4 text-[#14531f]"
        >
          <p className="font-extrabold">Check your email</p>
          <p className="mt-1 text-sm font-semibold">
            We sent a confirmation link to <strong>{email.trim()}</strong>. Open
            it to activate your CLIMB account and start planning.
          </p>
          <Link href="/login" className="bubble gold climb-btn mt-4 w-full">
            Go to Log in
          </Link>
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
            <label
              htmlFor="display-name"
              className="mb-1 block text-sm font-extrabold"
            >
              Display name
            </label>
            <input
              id="display-name"
              type="text"
              name="display_name"
              autoComplete="name"
              required
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="climb-input"
              placeholder="Aisha"
            />
          </div>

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

          <div>
            <label
              htmlFor="password"
              className="mb-1 block text-sm font-extrabold"
            >
              Password
            </label>
            <p
              id="password-hint"
              className="mb-1 text-xs font-semibold text-muted-foreground"
            >
              At least 6 characters.
            </p>
            <input
              id="password"
              type="password"
              name="password"
              autoComplete="new-password"
              aria-describedby="password-hint"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="climb-input"
            />
          </div>

          <div>
            <label
              htmlFor="time-zone"
              className="mb-1 block text-sm font-extrabold"
            >
              Time zone
            </label>
            <p
              id="time-zone-hint"
              className="mb-1 text-xs font-semibold text-muted-foreground"
            >
              Auto-detected from your browser. Used for midnight days and noon
              scoring deadlines.
            </p>
            <select
              id="time-zone"
              name="time_zone"
              aria-describedby="time-zone-hint"
              value={timeZone}
              onChange={(e) => setTimeZoneOverride(e.target.value)}
              className="climb-input"
            >
              {tzOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="bubble grape climb-btn mt-2 w-full"
          >
            {submitting ? "Creating account..." : "Sign up"}
          </button>
        </form>
      )}
    </AuthCard>
  );
}
