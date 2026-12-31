"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Users } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { playGoldChime } from "@/lib/sound";
import { createClient } from "@/lib/supabase/client";
import { getBrowserTimeZone, getTimeZoneOptions } from "@/lib/timezones";
import type { GroupRow, InviteRow } from "@/lib/types";

const noopSubscribe = () => () => {};

export default function GroupsPage() {
  const router = useRouter();
  const detectedTz = useSyncExternalStore(
    noopSubscribe,
    getBrowserTimeZone,
    () => "UTC"
  );

  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [tzOverride, setTzOverride] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [respondingId, setRespondingId] = useState<string | null>(null);

  const timeZone = tzOverride ?? detectedTz;
  const tzOptions = useMemo(() => getTimeZoneOptions(timeZone), [timeZone]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data: userData, error: userErr } = await supabase.auth.getUser();
      if (userErr || !userData.user) {
        router.push("/login?next=/groups");
        return;
      }

      const [groupsRes, invitesRes] = await Promise.all([
        supabase
          .from("groups")
          .select("id, name, time_zone, created_by, created_at")
          .order("created_at", { ascending: false }),
        supabase.rpc("my_invites"),
      ]);

      if (groupsRes.error) {
        setError(groupsRes.error.message);
        return;
      }
      if (invitesRes.error) {
        setError(invitesRes.error.message);
        return;
      }

      setGroups((groupsRes.data ?? []) as GroupRow[]);
      setInvites((invitesRes.data ?? []) as InviteRow[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load groups.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const supabase = createClient();
        const { data: userData, error: userErr } = await supabase.auth.getUser();
        if (userErr || !userData.user) {
          router.push("/login?next=/groups");
          return;
        }

        const [groupsRes, invitesRes] = await Promise.all([
          supabase
            .from("groups")
            .select("id, name, time_zone, created_by, created_at")
            .order("created_at", { ascending: false }),
          supabase.rpc("my_invites"),
        ]);

        if (!active) return;
        if (groupsRes.error) {
          setError(groupsRes.error.message);
          return;
        }
        if (invitesRes.error) {
          setError(invitesRes.error.message);
          return;
        }

        setGroups((groupsRes.data ?? []) as GroupRow[]);
        setInvites((invitesRes.data ?? []) as InviteRow[]);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Could not load groups.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void init();
    return () => {
      active = false;
    };
  }, [router]);

  async function handleCreateGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setStatusMessage(null);

    const trimmed = name.trim();
    if (!trimmed) {
      setError("Please enter a group name.");
      return;
    }

    setCreating(true);
    try {
      const supabase = createClient();
      const { data, error: rpcErr } = await supabase.rpc("create_group", {
        p_name: trimmed,
        p_time_zone: timeZone,
      });

      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }

      setName("");
      playGoldChime();
      const created = data as GroupRow;
      router.push(`/groups/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create group.");
    } finally {
      setCreating(false);
    }
  }

  async function handleRespondInvite(inviteId: string, accept: boolean) {
    setError(null);
    setStatusMessage(null);
    setRespondingId(inviteId);
    try {
      const supabase = createClient();
      const { error: rpcErr } = await supabase.rpc("respond_invite", {
        p_invite_id: inviteId,
        p_accept: accept,
      });

      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }

      if (accept) playGoldChime();
      setStatusMessage(accept ? "Joined group!" : "Invitation declined.");
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not respond to invitation."
      );
    } finally {
      setRespondingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="carved text-[38px] sm:text-[46px]">Friend Groups</h1>
        <p className="mt-1 inline-block rounded-full border-2 border-ink bg-parchment-light/95 px-3 py-0.5 text-sm font-bold text-[#6e3f1c]">
          Share finalized daily plans and compete on gated daily leaderboards.
        </p>
      </header>

      {error ? (
        <p
          role="alert"
          className="rounded-[var(--r-m)] border-[3px] border-ink bg-[#ffdddd] px-4 py-3 text-sm font-bold text-[#6e0f0f]"
        >
          {error}
        </p>
      ) : null}

      {statusMessage ? (
        <p
          role="status"
          aria-live="polite"
          className="rounded-[var(--r-m)] border-[3px] border-ink bg-[#dcfce0] px-4 py-3 text-sm font-bold text-[#14531f]"
        >
          {statusMessage}
        </p>
      ) : null}

      {/* Pending invitations */}
      {invites.length > 0 ? (
        <section className="panel rounded-[var(--r-l)] p-5 sm:p-6">
          <h2 className="text-[24px]">Pending invitations</h2>
          <ul className="mt-4 space-y-3">
            {invites.map((inv) => (
              <li
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--r-m)] border-[3px] border-ink bg-gold p-4 text-[#26160a]"
              >
                <div>
                  <p className="font-extrabold">{inv.group_name}</p>
                  <p className="text-sm font-semibold">
                    Invited by {inv.invited_by_name} · Time zone:{" "}
                    {inv.group_time_zone}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={respondingId === inv.id}
                    onClick={() => handleRespondInvite(inv.id, true)}
                    className="bubble moss climb-btn"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={respondingId === inv.id}
                    onClick={() => handleRespondInvite(inv.id, false)}
                    className="bubble flame climb-btn"
                  >
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* My groups */}
      <section className="panel rounded-[var(--r-l)] p-5 sm:p-6">
        <h2 className="text-[24px]">Your groups</h2>

        {loading ? (
          <p className="mt-3 text-sm font-semibold text-muted-foreground">
            Loading groups...
          </p>
        ) : groups.length === 0 ? (
          <p className="mt-3 text-sm font-semibold text-muted-foreground">
            You aren&apos;t in any groups yet. Create one below or wait for an
            invite!
          </p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {groups.map((g) => (
              <li key={g.id}>
                <Link
                  href={`/groups/${g.id}`}
                  className="flex h-full flex-col justify-between rounded-[var(--r-m)] border-[3px] border-ink bg-background p-4 no-underline hover:bg-muted"
                >
                  <div className="flex items-center gap-2">
                    <Users className="size-5 shrink-0" aria-hidden="true" />
                    <span className="text-lg font-extrabold">{g.name}</span>
                  </div>
                  <p className="mt-2 text-xs font-extrabold text-muted-foreground">
                    Time zone: {g.time_zone}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Create group */}
      <section className="panel rounded-[var(--r-l)] p-5 sm:p-6">
        <h2 className="text-[24px]">Create a group</h2>
        <form
          onSubmit={handleCreateGroup}
          className="mt-4 max-w-[460px] space-y-4"
        >
          <div>
            <label
              htmlFor="group-name"
              className="mb-1 block text-sm font-extrabold"
            >
              Group name
            </label>
            <input
              id="group-name"
              type="text"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Summit Squad"
              className="climb-input"
            />
          </div>

          <div>
            <label
              htmlFor="group-tz"
              className="mb-1 block text-sm font-extrabold"
            >
              Group time zone
            </label>
            <p
              id="group-tz-hint"
              className="mb-1 text-xs font-semibold text-muted-foreground"
            >
              Used to pick the default leaderboard date.
            </p>
            <select
              id="group-tz"
              aria-describedby="group-tz-hint"
              value={timeZone}
              onChange={(e) => setTzOverride(e.target.value)}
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
            disabled={creating}
            className="bubble grape climb-btn"
          >
            {creating ? "Creating..." : "Create group"}
          </button>
        </form>
      </section>
    </div>
  );
}
