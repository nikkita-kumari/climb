"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { GameCard, PageHeader } from "@/components/game-ui";
import { InstallAppButton } from "@/components/install-app-button";
import { ThemeSelector } from "@/components/theme-provider";
import { playGoldChime } from "@/lib/sound";
import { createClient } from "@/lib/supabase/client";
import { getGmtSelectOptions } from "@/lib/timezones";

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

  const tzOptions = useMemo(() => getGmtSelectOptions(timeZone), [timeZone]);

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
        setError(
          err instanceof Error ? err.message : "Could not load settings."
        );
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
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        subtitle="Manage your profile, GMT offset, and account."
      />

      <GameCard>
        <h2 className="section-title">Profile</h2>

        {loading ? (
          <p className="mt-3 text-sm font-medium text-muted-foreground">
            Loading your profile...
          </p>
        ) : (
          <form
            onSubmit={handleSaveProfile}
            className="mt-4 max-w-[440px] space-y-3.5"
          >
            {error ? (
              <p role="alert" className="alert alert-error">
                {error}
              </p>
            ) : null}

            {statusMessage ? (
              <p role="status" aria-live="polite" className="alert alert-success">
                {statusMessage}
              </p>
            ) : null}

            <div>
              <label
                htmlFor="account-email"
                className="mb-1 block text-xs font-bold text-espresso"
              >
                Google account
              </label>
              <input
                id="account-email"
                type="email"
                value={email}
                readOnly
                className="climb-input"
              />
            </div>

            <div>
              <label
                htmlFor="display-name"
                className="mb-1 block text-xs font-bold text-espresso"
              >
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
              <label
                htmlFor="time-zone"
                className="mb-1 block text-xs font-bold text-espresso"
              >
                GMT offset
              </label>
              <p
                id="tz-help"
                className="mb-1 text-xs font-medium text-muted-foreground"
              >
                Days reset at 12:00 AM; yesterday&apos;s scoring closes at noon.
              </p>
              <select
                id="time-zone"
                aria-describedby="tz-help"
                value={timeZone}
                onChange={(e) => setTimeZone(e.target.value)}
                className="climb-input"
              >
                {tzOptions.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="btn btn-primary"
            >
              {saving ? "Saving..." : "Save changes"}
            </button>
          </form>
        )}
      </GameCard>

      <GameCard>
        <h2 className="section-title">Appearance</h2>
        <p className="mt-1 text-sm font-medium text-muted-foreground">
          Switch between sunlit day, moonlit dark, or follow your device setting.
        </p>
        <div className="mt-3">
          <ThemeSelector />
        </div>
      </GameCard>

      <GameCard>
        <h2 className="section-title">Install app</h2>
        <p className="mt-1 text-sm font-medium text-muted-foreground">
          Add CLIMB to your phone home screen or desktop dock.
        </p>
        <div className="mt-3">
          <InstallAppButton showWhenUnavailable label="Install CLIMB" />
        </div>
      </GameCard>

      <GameCard>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="section-title">Account</h2>
            <p className="mt-0.5 text-sm font-medium text-muted-foreground">
              Sign out or permanently delete your account.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleLogout}
              disabled={signingOut}
              className="btn btn-secondary btn-sm"
            >
              {signingOut ? "Logging out..." : "Log out"}
            </button>
            <button
              type="button"
              onClick={openDeleteDialog}
              className="btn btn-destructive btn-sm"
            >
              Delete account
            </button>
          </div>
        </div>
      </GameCard>

      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-dialog-title"
        className="climb-dialog"
      >
        <form onSubmit={handleDeleteAccount} className="space-y-4">
          <h2 id="delete-dialog-title" className="text-[22px] text-espresso">
            Delete your account?
          </h2>
          <p className="text-sm font-medium text-muted-foreground">
            This permanently deletes all plans, scores, coins, streaks, and
            group memberships. Type <strong>DELETE</strong> to confirm.
          </p>

          {dialogError ? (
            <p role="alert" className="alert alert-error">
              {dialogError}
            </p>
          ) : null}

          <div>
            <label
              htmlFor="confirm-delete"
              className="mb-1 block text-xs font-bold text-espresso"
            >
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

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={closeDeleteDialog}
              className="btn btn-tertiary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={deleteConfirmText !== "DELETE" || deleting}
              className="btn btn-destructive"
            >
              {deleting ? "Deleting..." : "Confirm delete"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
