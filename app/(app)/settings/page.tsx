"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { InstallAppButton } from "@/components/install-app-button";
import { playGoldChime } from "@/lib/sound";
import { createClient } from "@/lib/supabase/client";
import { getTimeZoneOptions } from "@/lib/timezones";

type ProfileRow = {
  id: string;
  display_name: string;
  time_zone: string;
  coin_balance: number;
};

export default function SettingsPage() {
  const router = useRouter();
  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [timeZone, setTimeZone] = useState("UTC");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const tzOptions = useMemo(() => getTimeZoneOptions(timeZone), [timeZone]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const supabase = createClient();
        const { data: userData, error: userErr } = await supabase.auth.getUser();
        if (userErr || !userData.user) {
          router.push("/login?next=/settings");
          return;
        }
        if (!active) return;
        setEmail(userData.user.email ?? "");

        const { data: profile, error: profileErr } = await supabase
          .from("profiles")
          .select("id, display_name, time_zone, coin_balance")
          .eq("id", userData.user.id)
          .single<ProfileRow>();

        if (profileErr) {
          setError(profileErr.message);
          return;
        }
        if (!active) return;
        setDisplayName(profile.display_name);
        setTimeZone(profile.time_zone);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load settings.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [router]);

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setStatusMessage(null);

    const trimmed = displayName.trim();
    if (!trimmed) {
      setError("Display name cannot be empty.");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const { error: rpcError } = await supabase.rpc("update_profile", {
        p_display_name: trimmed,
        p_time_zone: timeZone,
      });

      if (rpcError) {
        setError(rpcError.message);
        return;
      }

      setDisplayName(trimmed);
      playGoldChime();
      setStatusMessage("Profile saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    setSigningOut(true);
    setError(null);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log out.");
      setSigningOut(false);
    }
  }

  function openDeleteDialog() {
    setDeleteConfirmText("");
    setDialogError(null);
    deleteDialogRef.current?.showModal();
  }

  function closeDeleteDialog() {
    deleteDialogRef.current?.close();
    setDeleteConfirmText("");
    setDialogError(null);
  }

  async function handleDeleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (deleteConfirmText !== "DELETE") return;

    setDeleting(true);
    setDialogError(null);
    try {
      const supabase = createClient();
      const { error: deleteErr } = await supabase.rpc("delete_account");
      if (deleteErr) {
        setDialogError(deleteErr.message);
        setDeleting(false);
        return;
      }

      await supabase.auth.signOut();
      deleteDialogRef.current?.close();
      router.push("/");
      router.refresh();
    } catch (err) {
      setDialogError(
        err instanceof Error ? err.message : "Could not delete account."
      );
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="carved text-[38px] sm:text-[46px]">Settings</h1>
        <p className="mt-1 inline-block rounded-full border-2 border-ink bg-parchment-light/95 px-3 py-0.5 text-sm font-bold text-[#6e3f1c]">
          Manage your profile, local day boundary, and account.
        </p>
      </header>

      <section className="panel rounded-[var(--r-l)] p-6">
        <h2 className="text-[24px]">Profile</h2>

        {loading ? (
          <p className="mt-4 text-sm font-semibold text-muted-foreground">
            Loading your profile...
          </p>
        ) : (
          <form onSubmit={handleSaveProfile} className="mt-4 max-w-[460px] space-y-4">
            {error ? (
              <p
                role="alert"
                className="rounded-[var(--r-s)] border-[3px] border-ink bg-[#ffdddd] px-3 py-2 text-sm font-bold text-[#6e0f0f]"
              >
                {error}
              </p>
            ) : null}

            {statusMessage ? (
              <p
                role="status"
                aria-live="polite"
                className="rounded-[var(--r-s)] border-[3px] border-ink bg-[#dcfce0] px-3 py-2 text-sm font-bold text-[#14531f]"
              >
                {statusMessage}
              </p>
            ) : null}

            <div>
              <label htmlFor="account-email" className="mb-1 block text-sm font-extrabold">
                Email
              </label>
              <input
                id="account-email"
                type="email"
                value={email}
                readOnly
                className="climb-input opacity-75"
              />
            </div>

            <div>
              <label htmlFor="display-name" className="mb-1 block text-sm font-extrabold">
                Display name
              </label>
              <input
                id="display-name"
                type="text"
                autoComplete="name"
                required
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="climb-input"
              />
            </div>

            <div>
              <label htmlFor="time-zone" className="mb-1 block text-sm font-extrabold">
                Time zone
              </label>
              <p
                id="tz-help"
                className="mb-1 text-xs font-semibold text-muted-foreground"
              >
                New days start at 12:00 AM and yesterday&apos;s scoring closes at
                12:00 PM in this time zone.
              </p>
              <select
                id="time-zone"
                aria-describedby="tz-help"
                value={timeZone}
                onChange={(e) => setTimeZone(e.target.value)}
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
              disabled={saving}
              className="bubble grape climb-btn"
            >
              {saving ? "Saving..." : "Save changes"}
            </button>
          </form>
        )}
      </section>

      <section className="panel rounded-[var(--r-l)] p-6">
        <h2 className="text-[24px]">Install app</h2>
        <p className="mt-1 text-sm font-semibold text-muted-foreground">
          Install CLIMB on your phone or desktop for quick full-screen access
          from your home screen or dock.
        </p>
        <div className="mt-4">
          <InstallAppButton showWhenUnavailable label="Install CLIMB" />
        </div>
      </section>

      <section className="panel rounded-[var(--r-l)] p-6">
        <h2 className="text-[24px]">Session</h2>
        <p className="mt-1 text-sm font-semibold text-muted-foreground">
          Sign out of CLIMB on this device.
        </p>
        <button
          type="button"
          onClick={handleLogout}
          disabled={signingOut}
          className="bubble gold climb-btn mt-4"
        >
          {signingOut ? "Logging out..." : "Log out"}
        </button>
      </section>

      <section className="panel rounded-[var(--r-l)] border-ink p-6">
        <h2 className="text-[24px]">Danger zone</h2>
        <p className="mt-1 text-sm font-semibold text-muted-foreground">
          Deleting your account permanently removes your plans, scores, coin
          history, streaks, notifications, and group memberships.
        </p>
        <button
          type="button"
          onClick={openDeleteDialog}
          className="bubble flame climb-btn mt-4"
        >
          Delete account
        </button>
      </section>

      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-dialog-title"
        className="climb-dialog"
      >
        <form onSubmit={handleDeleteAccount} className="space-y-4">
          <h2 id="delete-dialog-title" className="text-[24px]">
            Delete your account?
          </h2>
          <p className="text-sm font-semibold text-muted-foreground">
            This cannot be undone. Type <strong>DELETE</strong> below to confirm
            permanent deletion of your CLIMB account.
          </p>

          {dialogError ? (
            <p
              role="alert"
              className="rounded-[var(--r-s)] border-[3px] border-ink bg-[#ffdddd] px-3 py-2 text-sm font-bold text-[#6e0f0f]"
            >
              {dialogError}
            </p>
          ) : null}

          <div>
            <label htmlFor="confirm-delete" className="mb-1 block text-sm font-extrabold">
              Type DELETE to confirm
            </label>
            <input
              id="confirm-delete"
              type="text"
              autoComplete="off"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              className="climb-input"
              placeholder="DELETE"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={closeDeleteDialog}
              className="bubble sky climb-btn"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={deleteConfirmText !== "DELETE" || deleting}
              className="bubble flame climb-btn"
            >
              {deleting ? "Deleting..." : "Confirm delete"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}

