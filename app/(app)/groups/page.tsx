"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Users } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { GameCard, PageHeader, StatusBadge } from "@/components/game-ui";
import { playGoldChime } from "@/lib/sound";
import { createClient } from "@/lib/supabase/client";
import {
  formatGmtOffset,
  getBrowserTimeZone,
  getGmtSelectOptions,
} from "@/lib/timezones";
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
  const tzOptions = useMemo(() => getGmtSelectOptions(timeZone), [timeZone]);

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
          setError(
            err instanceof Error ? err.message : "Could not load groups."
          );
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
      setStatusMessage(accept ? "Joined group." : "Invitation declined.");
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
    <div className="space-y-5">
      <PageHeader
        title="Groups"
        subtitle="Share finalized plans and compare daily scores after submitting."
      />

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

      {invites.length > 0 ? (
        <GameCard variant="featured">
          <div className="mb-3 flex items-center gap-2">
            <h2 className="section-title">Pending invitations</h2>
            <StatusBadge tone="warning">{invites.length}</StatusBadge>
          </div>
          <ul className="divide-y divide-border/20">
            {invites.map((inv) => (
              <li
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div>
                  <p className="text-sm font-bold text-espresso">
                    {inv.group_name}
                  </p>
                  <p className="text-xs font-medium text-muted-foreground">
                    Invited by {inv.invited_by_name} ·{" "}
                    {formatGmtOffset(inv.group_time_zone)}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={respondingId === inv.id}
                    onClick={() => handleRespondInvite(inv.id, true)}
                    className="btn btn-success btn-sm"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={respondingId === inv.id}
                    onClick={() => handleRespondInvite(inv.id, false)}
                    className="btn btn-tertiary btn-sm"
                  >
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </GameCard>
      ) : null}

      <GameCard>
        <h2 className="section-title mb-2">Your groups</h2>
        {loading ? (
          <p className="text-sm font-medium text-muted-foreground">
            Loading groups...
          </p>
        ) : groups.length === 0 ? (
          <p className="text-sm font-medium text-muted-foreground">
            You aren&apos;t in any groups yet. Create one below to get started.
          </p>
        ) : (
          <ul className="divide-y divide-border/20">
            {groups.map((g) => (
              <li key={g.id}>
                <Link
                  href={`/groups/${g.id}`}
                  className="flex items-center justify-between gap-3 py-3 no-underline hover:text-espresso"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex size-9 items-center justify-center rounded-[10px] border border-border-soft bg-parchment-mid text-muted-foreground">
                      <Users className="size-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-espresso">{g.name}</p>
                      <p className="text-xs font-medium text-muted-foreground">
                        {formatGmtOffset(g.time_zone)}
                      </p>
                    </div>
                  </div>
                  <ChevronRight
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </GameCard>

      <GameCard>
        <h2 className="section-title">Create a group</h2>
        <form
          onSubmit={handleCreateGroup}
          className="mt-3 max-w-[440px] space-y-3.5"
        >
          <div>
            <label
              htmlFor="group-name"
              className="mb-1 block text-xs font-bold text-espresso"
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
              className="mb-1 block text-xs font-bold text-espresso"
            >
              Group GMT offset
            </label>
            <select
              id="group-tz"
              value={timeZone}
              onChange={(e) => setTzOverride(e.target.value)}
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
            disabled={creating}
            className="btn btn-primary"
          >
            {creating ? "Creating..." : "Create group"}
          </button>
        </form>
      </GameCard>
    </div>
  );
}
